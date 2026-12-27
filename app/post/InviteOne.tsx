"use client";

/**
 * Inviting one fractional, the same wherever a member can (owner, Dec 23, 2026: a tap on a friend only offered LinkedIn,
 * "no one's ever going to do that").
 *
 *   EmailInvite      "Pat's email" and Send invite, in the row. Enter sends. Merlin sends the invite with the member's own
 *                    link, by the rules every invite has (lib/grow.ts). A line under it says what happens to the address:
 *                    on Merlin's record, where other members can unlock it ("+3 credits" when one is really earned), or for this
 *                    invite only. An address of a member already on Merlin sends nothing and offers MemberConnect.
 *   MemberConnect    someone on Merlin already (owner, Dec 23, 2026: "just connect them on platform"): one tap asks
 *                    them, on Merlin only ("Request sent"), and their yes on Home connects the two. No message, no email.
 *   WrongEmail       "Wrong email?" on an invite that just went to a typed address: once, to the right one.
 *   LinkedInInvite   second, and quiet: a small sheet with the note and the join link to read, "Copy and open LinkedIn", then
 *                    "Paste it into your message". LinkedIn documents no link that opens or fills a message, so none is claimed.
 *                    The invite counts as sent only on "I sent it", never when the page opens.
 *   InviteOneSheet   the two together, where there is no row to open (Connect with no address on file).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { GrowNote } from "@/lib/grow";
import { linkedinGo, type LinkedInGo } from "@/lib/linkedinLink";
import type { MemberSeen } from "@/lib/growMine";
import { copyText } from "./hooks";
import { connectMember, fixInvite, loadGrowNote, sendInvite } from "./growStore";
import { Sheet } from "./ui";
import "./inviteOne.css";

/** Who: someone on the member's network list (`kc`), or a fractional on Merlin's record ("r:<record>", "s:<seat>"). */
export interface InviteWho {
  kc?: string;
  who?: string;
  /** Opened from the monthly email's button (lib/inviteMonthly.ts): Admin counts what came from it. */
  monthly?: true;
}
export interface InviteDone {
  /** What the row says now: "Invited", or when it goes. */
  words: string;
  saved: boolean;
  earned: number;
  bonus: number;
  /** The invite just sent to a typed address: "Wrong email?" corrects it. */
  fix?: string;
}
const EMAIL_RE = /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i;
export const BAD_EMAIL = "Check the email. It looks like pat@company.com.";
export const firstOf = (name: string) => name.trim().split(/\s+/)[0] || "them";
const mailHint = (first: string) => `${first.toLowerCase().replace(/[^a-z]/g, "") || "pat"}@company.com`;
/** What happens to the address, in a few words, before it is sent. */
export const SHARE_WORDS = "Other members can unlock this contact once you send.";
export const KEEP_WORDS = "Used only for this invite.";

export const doneOf = (r: { waiting?: number; saved?: boolean; earned?: number; bonus?: number; id?: string; fix?: true }): InviteDone => ({
  words: r.waiting ? "Invite goes out by tomorrow" : "Invited",
  saved: !!r.saved,
  earned: r.earned ?? 0,
  bonus: r.bonus ?? 0,
  ...(r.fix && r.id ? { fix: r.id } : {}),
});

/** The invite's note for one person, read when their row or sheet opens. */
/** `turn`: one more, and the note is asked for again (Try again). */
export function useInviteNote(t: InviteWho, preload?: GrowNote, turn = 0): GrowNote | { error: string } | null {
  const [note, setNote] = useState<GrowNote | { error: string } | null>(preload ?? null);
  const { kc, who } = t;
  useEffect(() => {
    if (preload) return;
    let live = true;
    if (turn) setNote(null);
    void loadGrowNote({ kc, who }).then((r) => live && setNote(r));
    return () => {
      live = false;
    };
  }, [kc, who, preload, turn]);
  // The caller's own may land after this opened: it is the answer then, and the read above was let go.
  return preload ?? note;
}

/**
 * Connect, for someone on Merlin already: one tap asks them, on Merlin only. Nothing here asks for or uses an email. `named`:
 * "Connect with Jo", where the row is about someone else (an address that turned out to be Jo's).
 */
export function MemberConnect({ m, named = false, className = "m-btn m-btn-secondary m-btn-sm" }: { m: MemberSeen; named?: boolean; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState<"asked" | "connected" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const st = now ?? (m.connected ? "connected" : m.asked ? "asked" : "new");
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    const r = await connectMember(m.id);
    setBusy(false);
    if (r.error) return setErr(r.error);
    setNow(r.connect ?? "asked");
  };
  return (
    <span className="iv1-con" data-member-connect={st}>
      {st !== "new" ? (
        <span className="iv1-done" role="status">
          {st === "connected" ? "Connected" : "Request sent"}
        </span>
      ) : (
        <button type="button" className={className} disabled={busy} onClick={() => void go()} aria-label={`Connect with ${m.first}`}>
          {busy ? "Connecting…" : `Connect${named ? ` with ${m.first}` : ""}`}
        </button>
      )}
      {err && (
        <span className="iv1-err" role="alert">
          {err}
        </span>
      )}
    </span>
  );
}

/** An invite that turned out to be for a member: who it is, and Connect in place of every way to invite them. */
export function MemberFound({ m }: { m: MemberSeen }) {
  return (
    <div className="iv1-found" data-member-found>
      <p className="iv1-ok" role="status">
        {m.name} is on Merlin already.
      </p>
      <MemberConnect m={m} named className="m-btn m-btn-primary" />
    </div>
  );
}

/** "Wrong email?" on an invite that just went to a typed address: the field again, once, and the invite goes to the right one. */
export function WrongEmail({ id: invite, name }: { id: string; name: string }) {
  const id = useId();
  const first = firstOf(name);
  const [step, setStep] = useState<"link" | "open" | "done">("link");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [member, setMember] = useState<MemberSeen | null>(null);
  const [said, setSaid] = useState("");
  const going = useRef(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (step === "open") box.current?.focus();
  }, [step]);
  const send = async () => {
    if (going.current) return;
    const v = email.trim();
    if (!EMAIL_RE.test(v)) {
      setErr(v ? BAD_EMAIL : `Type ${first}'s email first.`);
      box.current?.focus();
      return;
    }
    going.current = true;
    setBusy(true);
    setErr(null);
    const r = await fixInvite(invite, v);
    going.current = false;
    setBusy(false);
    if (r.member) return setMember(r.member);
    if (r.error) return setErr(r.error);
    setSaid(`${r.waiting ? "The new invite goes out by tomorrow." : `Sent to ${v}.`}${r.fixed === "review" ? " Merlin checks the old one." : ""}`);
    setStep("done");
  };
  if (step === "done")
    return (
      <p className="iv1-ok iv1-fixed" role="status" data-wrong-email="done">
        {said}
      </p>
    );
  if (step === "link")
    return (
      <button type="button" className="iv1-li" onClick={() => setStep("open")} data-wrong-email="link">
        Wrong email?
      </button>
    );
  if (member) return <MemberFound m={member} />;
  return (
    <form className="iv1-mail" noValidate onSubmit={(e) => (e.preventDefault(), void send())} data-wrong-email="open">
      <label htmlFor={id}>{first}&apos;s right email</label>
      <span className="iv1-line">
        <input
          ref={box}
          id={id}
          type="email"
          inputMode="email"
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={mailHint(first)}
          value={email}
          onChange={(e) => (setEmail(e.target.value), setErr(null))}
          aria-invalid={!!err}
          aria-describedby={`${id}-w`}
        />
        <button type="submit" className="m-btn m-btn-primary" disabled={busy}>
          {busy ? "Sending…" : "Send invite"}
        </button>
      </span>
      <span className={err ? "iv1-err" : "iv1-why"} id={`${id}-w`} role={err ? "alert" : undefined}>
        {err ?? "You can correct an email once."}
      </span>
    </form>
  );
}

export function EmailInvite({ t, name, note, onDone, onAddress, children }: { t: InviteWho; name: string; note: GrowNote | { error: string } | null; onDone: (d: InviteDone) => void; /** Fills in the address without a send (a sheet with its own Send). */ onAddress?: (email: string) => void; /** Message on LinkedIn, second: gone once the address turns out to be a member's. */ children?: ReactNode }) {
  const id = useId();
  const first = firstOf(name);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [member, setMember] = useState<MemberSeen | null>(null);
  const going = useRef(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: false }), []);
  const n = note && !("error" in note) ? note : null;
  const v = email.trim();
  // One of the member's own contacts, picked here: theirs, so it is never added to Merlin.
  const mine = !!n?.maybe?.includes(v.toLowerCase());
  const shares = !!n?.shares && !mine;
  const send = async () => {
    if (going.current) return;
    if (!EMAIL_RE.test(v)) {
      setErr(v ? BAD_EMAIL : `Type ${first}'s email first.`);
      box.current?.focus();
      return;
    }
    if (onAddress) return onAddress(v);
    going.current = true;
    setBusy(true);
    setErr(null);
    // Added to Merlin only when the line under the field said so.
    const r = await sendInvite({ ...t, email: v, how: "send", ...(shares ? { share: true } : {}) });
    if (r.error) {
      // On Merlin already: nothing went, and Connect takes the button's place, for whoever owns the address.
      if (r.member) setMember(r.member);
      setErr(r.error);
      setBusy(false);
      going.current = false;
      return;
    }
    setBusy(false);
    going.current = false;
    onDone(doneOf(r));
  };
  return (
    <form className="iv1-mail" noValidate onSubmit={(e) => (e.preventDefault(), void send())} data-invite-email-form>
      <label htmlFor={id}>{first}&apos;s email</label>
      <span className="iv1-line">
        <input
          ref={box}
          id={id}
          type="email"
          inputMode="email"
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={mailHint(first)}
          value={email}
          onChange={(e) => (setEmail(e.target.value), setErr(null), setMember(null))}
          aria-invalid={!!err && !member}
          aria-describedby={`${id}-w`}
          data-invite-email
        />
        {member ? (
          <MemberConnect m={member} named className="m-btn m-btn-primary" />
        ) : (
          <button type="submit" className="m-btn m-btn-primary" disabled={busy} data-invite-send-one>
            {busy ? "Sending…" : "Send invite"}
          </button>
        )}
      </span>
      {member ? (
        // Good news, said plainly: red is for an address that won't do.
        <span className="iv1-ok" id={`${id}-w`} role="status" data-invite-member>
          {member.name} is on Merlin already.
        </span>
      ) : err ? (
        <span className="iv1-err" id={`${id}-w`} role="alert">
          {err}
        </span>
      ) : (
        <span className="iv1-why" id={`${id}-w`} data-shares={n ? (shares ? "1" : "0") : undefined}>
          {n ? (shares ? SHARE_WORDS : KEEP_WORDS) : ""}
          {shares && !!n?.earns && <b data-earns>+{n.earns} {n.earns === 1 ? "credit" : "credits"}</b>}
        </span>
      )}
      {!!n?.maybe?.length && !v && (
        <span className="iv1-maybe" data-invite-maybe>
          In your contacts. {first}&apos;s?
          {n.maybe.map((e) => (
            <button key={e} type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => (setEmail(e), setErr(null), box.current?.focus())}>
              {e}
            </button>
          ))}
        </span>
      )}
      {!member && children}
    </form>
  );
}

/** The address an invite goes to, when the member's own sources have several for them: the most recent first, theirs to switch. */
export function MailPick({ name, mails, value, onPick }: { name: string; mails: NonNullable<GrowNote["mails"]>; value: string; onPick: (email: string) => void }) {
  const id = useId();
  return (
    <fieldset className="iv1-pick" data-invite-mails>
      <legend>Which email is {firstOf(name)}&apos;s?</legend>
      {mails.map((m) => (
        <label key={m.email} className={m.email === value ? "on" : ""}>
          <input type="radio" name={id} checked={m.email === value} onChange={() => onPick(m.email)} />
          <span>
            <b>{m.email}</b>
            {m.last && <small>Last contact {new Date(`${m.last.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}</small>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** "Message on LinkedIn", quiet, with its sheet. `note` and `link` when the caller has them, else the invite's own. */
export function LinkedInInvite({ t, name, note, text, go, onSent, className = "iv1-li", children }: { t: InviteWho; name: string; note?: GrowNote | { error: string } | null; text?: string; go?: LinkedInGo; onSent: () => Promise<unknown> | void; className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} type="button" className={className} onClick={() => setOpen(true)} data-invite-linkedin>
        {children ?? "Message on LinkedIn"}
      </button>
      {open && <LinkedInSheet t={t} name={name} note={note ?? undefined} text={text} go={go} onClose={() => setOpen(false)} restore={() => btn.current} onSent={onSent} />}
    </>
  );
}

/** The caller has its own words: nothing to ask for. One object, so the read below never runs twice for it. */
const NO_NOTE = {} as GrowNote;

function LinkedInSheet({ t, name, note: had, text: own, go: ownGo, onClose, restore, onSent }: { t: InviteWho; name: string; note?: GrowNote | { error: string }; text?: string; go?: LinkedInGo; onClose: () => void; restore: () => HTMLElement | null; onSent: () => Promise<unknown> | void }) {
  const first = firstOf(name);
  const id = useId();
  const [turn, setTurn] = useState(0);
  const read = useInviteNote(own ? {} : t, own ? NO_NOTE : had && !("error" in had) ? had : undefined, turn);
  const n = !own && read && !("error" in read) ? read : null;
  const link = n ? new URL(n.link, window.location.origin).href : "";
  const start = own ?? (n ? `${n.note}\n\n${link}` : "");
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? start;
  const [step, setStep] = useState<"copy" | "paste">("copy");
  const [copied, setCopied] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = ownGo ?? n?.linkedin ?? linkedinGo({ name });
  const copy = () => void copyText(text).then(setCopied);
  const sent = async () => {
    setBusy(true);
    setErr(null);
    // Kept as sent now, on the member's word. A caller with its own record (no `t`) keeps it there (onSent).
    const r = !t.kc && !t.who ? null : await sendInvite({ ...t, how: "linkedin" });
    if (r?.error) {
      setBusy(false);
      return setErr(r.error);
    }
    await onSent();
    onClose();
  };
  return (
    <Sheet title={step === "copy" ? `Message ${first} on LinkedIn` : "Paste it into your message"} onClose={onClose} dialog className="iv1-over" restore={restore}>
      <div className="ui3 u3 iv1-sheet" data-linkedin-sheet={step}>
        {step === "paste" && (
          <p className="iv1-say" role="status">
            {copied ? (go.kind === "profile" ? `On ${first}'s profile, tap Message, then paste.` : `Pick ${first} in the list, tap Message, then paste.`) : "The note didn't copy. Select it here and copy it."}
          </p>
        )}
        <label className="m-sr" htmlFor={id}>
          Your note to {first}, with your link
        </label>
        {!start && !read ? (
          <p className="iv1-say" role="status">
            Getting your note ready…
          </p>
        ) : read && "error" in read ? (
          <>
            <p className="iv1-err" role="alert">
              {String(read.error)}
            </p>
            <button type="button" className="m-btn m-btn-secondary iv1-wide" onClick={() => setTurn((n) => n + 1)} data-linkedin-again>
              Try again
            </button>
          </>
        ) : (
          <textarea id={id} rows={8} maxLength={2000} value={text} onChange={(e) => setTyped(e.target.value)} data-linkedin-note />
        )}
        {err && (
          <p className="iv1-err" role="alert">
            {err}
          </p>
        )}
        {start && step === "copy" && (
          <a className="m-btn m-btn-primary iv1-wide" href={go.href} target="_blank" rel="noopener noreferrer" data-linkedin-open={go.kind} onClick={() => (copy(), setStep("paste"))}>
            Copy and open LinkedIn
          </a>
        )}
        {step === "paste" && (
          <>
            <button type="button" className="m-btn m-btn-primary iv1-wide" disabled={busy} onClick={() => void sent()} data-linkedin-sent>
              {busy ? "Saving…" : "I sent it"}
            </button>
            <a className="m-btn m-btn-ghost iv1-wide" href={go.href} target="_blank" rel="noopener noreferrer" onClick={copy}>
              Copy and open again
            </a>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Someone with no address on file, where there is no row to open: the same field, then LinkedIn. */
export function InviteOneSheet({ t, name, onClose, restore, onDone }: { t: InviteWho; name: string; onClose: () => void; restore?: () => HTMLElement | null; onDone: (d: InviteDone) => void }) {
  const note = useInviteNote(t);
  return (
    <Sheet title={`Invite ${firstOf(name)} to Merlin`} onClose={onClose} dialog className="iv1-over" restore={restore}>
      <div className="ui3 u3 iv1-sheet" data-invite-one-sheet>
        <EmailInvite t={t} name={name} note={note} onDone={onDone}>
          <LinkedInInvite t={t} name={name} note={note} onSent={() => onDone(doneOf({}))} />
        </EmailInvite>
      </div>
    </Sheet>
  );
}
