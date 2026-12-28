"use client";

/**
 * Connect (owner 2026-12-13, lib/connectCore.ts): wherever a fractional who isn't on Merlin shows (Fractionals rows and
 * cards in every look, a seat holder on a company, Your network, peer search, a warm path), a small "Connect" button
 * takes the place of the old "Not on Merlin" label.
 *
 *   Tap        sends it (owner, Dec 18). With an email Merlin holds or one in the member's own contacts, Merlin sends the
 *              member's default note at once and never shows the address: the button reads "Invite sent" before
 *              the answer is back, and turns back with the reason if it fails. Where the list knows there is no address
 *              (`reach`, lib/grow.ts connectReach), the tap opens the sheet at once. Without one, the sheet asks the member
 *              for it, one field and Send invite, saying what happens to the address, with Message on LinkedIn second
 *              (InviteOne.tsx, the same everywhere a member invites). Writing their own note first is in
 *              the card's "..." menu (ConnectWrite).
 *   After      "Invite sent", one quiet line the size of the button; the date is its tooltip. "Send again" after 24 hours, 3 sends in all, never
 *              after "Don't invite me again". The limit is said at the moment it applies.
 *   Joined     "Connected" on every card for that member.
 */
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import type { GrowNote } from "@/lib/grow";
import { CONNECT_FROM_WORDS, CONNECT_WORDS, connectAsks, connectDraft, connectLimit, connectStage, type ConnectStage } from "@/lib/connectCore";
import { useToast } from "../ui/shared";
import { copyText } from "./hooks";
import { fmtStamp } from "./RoleDate";
import { loadGrowNote, sendInvite } from "./growStore";
import { Sheet } from "./ui";
import type { MemberSeen } from "@/lib/growMine";
import { InviteOneSheet, KEEP_WORDS, LinkedInInvite, MemberConnect, MemberFound, SHARE_WORDS } from "./InviteOne";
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
  /**
   * What one tap does, when the list worked it out (lib/grow.ts connectReach): "send" sends; "ask" (no address anywhere)
   * and "copy" (Merlin can't email them now) open the sheet at once, with nothing flashed as sent first.
   */
  reach?: "send" | "ask" | "copy";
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

/**
 * One tap (owner, Dec 18: "if they hit Connect" (Invite since Dec 23), "they should just send that invite out. Say, connection sent. And that's
 * it."): the Invite tap is the member's tap. Merlin sends the default note at once and the button turns into
 * "Invite sent" before the answer is back. A failure turns it back and says why. Only when Merlin has no address
 * for them does the sheet open, to ask for one. Writing their own note first is in the card's "..." menu (ConnectWrite).
 */
export function ConnectInvite({ p, me, className = "", onDone, stop, card }: { p: ConnectWho; me: string | null; className?: string; onDone?: () => void; stop?: boolean; /** On a small card: "Invited" is a label over the card's buttons, never cut, and Send again stands with them. */ card?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState<{ err: string | null } | null>(null);
  const [at, setAt] = useState<string | undefined>(p.at);
  const [n, setN] = useState<number>(p.n ?? (p.at ? 1 : 0));
  const [just, setJust] = useState(false);
  const going = useRef(false);
  /** The send said there is no address: the sheet asks for one. */
  const [asked, setAsked] = useState(false);
  /** On Merlin already, found by the send: nothing went, and the button connects them there. */
  const [member, setMember] = useState<MemberSeen | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setAt(p.at);
    setN(p.n ?? (p.at ? 1 : 0));
  }, [p.at, p.n]);
  useEffect(() => {
    if (!just) return;
    const t = window.setTimeout(() => setJust(false), 2400);
    return () => window.clearTimeout(t);
  }, [just]);
  const stage = connectStage({ at, n, connected: p.connected }, Date.now());
  if (stage === "connected") return <ConnectedPill className={className} />;
  if (member)
    return (
      <span onClick={(e) => stop && e.stopPropagation()}>
        <MemberConnect m={member} className={`btn cn-btn ${className}`} />
      </span>
    );
  const first = firstOf(p.name);
  /** The one tap: sent now, in the button, with the default note. */
  const send = async (e: MouseEvent) => {
    if (stop) e.stopPropagation();
    if (going.current) return;
    // No address Merlin can email: straight to the sheet that asks for one (or says why), never "Invite sent" first.
    if (p.reach === "ask" || p.reach === "copy") return setOpen({ err: null });
    going.current = true;
    const was = { at, n };
    setAt(new Date().toISOString());
    setN((x) => x + 1);
    setJust(true);
    const r = await sendInvite({ who: p.who, how: "send" });
    going.current = false;
    if (r.error) {
      setAt(was.at);
      setN(was.n);
      setJust(false);
      if (r.member) return setMember(r.member), toast(r.error);
      // No address anywhere: the sheet asks for one. Merlin can't email now: the sheet offers the note to copy.
      if (connectAsks(r.error)) setAsked(true), setOpen({ err: null });
      else if (/Copy the note|open your email/i.test(r.error)) setOpen({ err: r.error });
      else toast(r.error, true);
      return;
    }
    onDone?.();
  };
  const sentNow = () => {
    setAt(new Date().toISOString());
    setN((x) => x + 1);
    setJust(true);
    setOpen(null);
    onDone?.();
  };
  const sheet = open && (p.reach === "ask" || asked) ? (
    <InviteOneSheet t={{ who: p.who }} name={p.name} onClose={() => setOpen(null)} restore={() => btn.current} onDone={sentNow} />
  ) : open && (
    <ConnectSheet
      p={p}
      me={me}
      stage={stage}
      at={at}
      n={n}
      err0={open.err}
      onClose={() => setOpen(null)}
      restore={() => btn.current}
      onDone={sentNow}
    />
  );
  if (stage === "new")
    return (
      <>
        <button ref={btn} type="button" className={`btn cn-btn ${className}`} data-connect={p.who} data-connect-reach={p.reach} onClick={(e) => void send(e)}>
          {CONNECT_WORDS.button}
        </button>
        {sheet}
      </>
    );
  // Sent: one quiet line the size of the button. The date and any limit are its tooltip, and a tap says them.
  const limit = connectLimit(stage);
  const said = [at ? `Sent ${fmtStamp(at)}.` : "", limit ?? ""].filter(Boolean).join(" ");
  return (
    <>
      <span className={`cn-sent ${card ? "cn-card " : ""}${className}`} data-connect-state={stage}>
        <button
          ref={btn}
          type="button"
          className={`btn cn-pill${just ? " cn-just" : ""}`}
          data-connect-pending={at}
          title={said || undefined}
          aria-label={`${CONNECT_WORDS.pending} to ${first}. ${said}`.trim()}
          onClick={(e) => {
            if (stop) e.stopPropagation();
            if (said) toast(said);
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="cn-long">{card ? CONNECT_WORDS.invited : CONNECT_WORDS.pending}</span>
          <span className="cn-short" aria-hidden>
            {CONNECT_WORDS.sent}
          </span>
        </button>
        {stage === "again" && (
          <button type="button" className="btn cn-again" data-connect-again onClick={(e) => void send(e)}>
            {CONNECT_WORDS.again}
          </button>
        )}
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {just ? `${CONNECT_WORDS.pending} to ${first}.` : ""}
      </span>
      {sheet}
    </>
  );
}

/**
 * Write your own note first: from the card's "..." menu, never in the way of the one tap. The same sheet, opened
 * straight away; it sends only on Send.
 */
export function ConnectWrite({ p, me, onClose, onDone }: { p: ConnectWho; me: string | null; onClose: () => void; onDone?: () => void }) {
  const stage = connectStage({ at: p.at, n: p.n ?? (p.at ? 1 : 0), connected: p.connected }, Date.now());
  if (stage === "connected") return null;
  return (
    <ConnectSheet
      p={p}
      me={me}
      stage={stage}
      at={p.at}
      n={p.n ?? (p.at ? 1 : 0)}
      err0={null}
      onClose={onClose}
      restore={() => null}
      onDone={() => {
        onClose();
        onDone?.();
      }}
    />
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
  err0,
}: {
  p: ConnectWho;
  me: string | null;
  stage: ConnectStage;
  at?: string;
  n: number;
  err0: string | null;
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
  const [err, setErr] = useState<string | null>(err0);
  /** On Merlin already, found by the send: Connect takes the place of every way to invite. */
  const [member, setMember] = useState<MemberSeen | null>(null);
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
  /** The address they add goes on Merlin's record of the person, and the hint under the field says so. */
  const shares = ask && !!note && note !== "failed" && !!note.shares;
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
      ...(ask ? { email: typed, ...(shares ? { share: true } : {}) } : {}),
    });
    setBusy(false);
    going.current = false;
    if (r.member) return setMember(r.member);
    if (r.error) return setErr(r.error);
    // The button behind the sheet says it: "Invite sent".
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
      if (r.member) return setMember(r.member);
      if (r.error) return setErr(r.error);
      onDone();
    } finally {
      going.current = false;
      setCopying(false);
    }
  };
  const subject = c?.subject ?? `${me ?? "A fractional"} would like to refer you business`;
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(withLink(text, link))}`;
  const title = stage === "new" ? `Invite ${first}` : limit ? CONNECT_WORDS.pending : `Send again to ${first}`;
  if (member)
    return (
      <Sheet title={`Connect with ${member.first}`} onClose={onClose} dialog className="cn-sheet" restore={restore}>
        <MemberFound m={member} />
      </Sheet>
    );
  return (
    <Sheet title={title} onClose={onClose} dialog className="cn-sheet" restore={restore}>
      <div className="cn">
        {stage !== "new" && at && (
          <p className={`cn-state${limit ? " cn-state-wait" : ""}`} role="status">
            <b>
              {CONNECT_WORDS.pending} {fmtStamp(at)}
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
                  {shares ? SHARE_WORDS : KEEP_WORDS}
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
              {note && note !== "failed" && <LinkedInInvite t={{ who: p.who }} name={p.name} text={withLink(text, link)} go={note.linkedin} onSent={onDone} className="btn btn-lg cn-secondary" />}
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
