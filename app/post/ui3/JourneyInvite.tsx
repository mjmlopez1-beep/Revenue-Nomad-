"use client";

/**
 * The journey's community step (app/post/journey.ts "invite"), in the sheet Home's "Invite a fractional" opens.
 * Owner's beta notes (2026-12-04): "Share it" opened the phone's share list and "Email it" seemed to do nothing,
 * so it is two plain parts now:
 *
 *  1. Find a fractional you know, by name: the same people Team up and Refer it find (lib/peers.ts joinFind),
 *     members on Merlin (On Merlin already) and fractionals not on it yet. For one of those: Copy invite, Find
 *     Message on LinkedIn (the note to copy, then their profile, ../InviteOne.tsx), and Open in Gmail only when their address is known to the
 *     member (it goes into the Gmail link, never on screen).
 *  2. Your invite link: Copy, Post it on LinkedIn (LinkedIn's own share page with the link) and Copy the message.
 *
 * The reward is said plainly where it applies. Every way is the member's own tap, and each one counts for the step
 * (the journeyMark action, kept on their profile), never just opening the sheet.
 *
 * Flow 1, the invite is a favor (lib/grow.ts): when Merlin has the person's address (a typed email, or one the member
 * knows), the member reads the note Merlin would send ("<Name> wants to be able to send you work") and taps Send. Merlin
 * sends it once as "<Name> via Merlin", open 7 days, with one reminder on day 5. Copy, LinkedIn and Gmail stay as they were.
 */
import { useEffect, useId, useState } from "react";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FIND_MIN, inviteText, standingOf, standingWords, type JoinInvite, type PeerFind, type PeerFindResult } from "@/lib/peersCore";
import { gmailLink } from "@/lib/moveNote";
import { useToast } from "../../ui/shared";
import { trySave } from "../../ui/tryAgain";
import { useApp } from "../shell/pages";
import { WARM_OPENS } from "@/lib/paths/types";
import { copyText } from "../hooks";
import type { MemberSeen } from "@/lib/growMine";
import { EmailInvite, LinkedInInvite, MemberConnect, MemberFound } from "../InviteOne";
import { linkedinGo } from "@/lib/linkedinLink";
import { inviteMessage, inviteUrl } from "../earnBack";
import { findToInvite, loadJoinInvite } from "../peersStore";
import { loadGrowNote, sendInvite } from "../growStore";
import type { GrowNote } from "@/lib/grow";
import { Ic } from "./icons";
import { Av } from "./parts";
import "./journey.css";

/** An address that can take mail: something@something.tld, nothing else checked. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** LinkedIn's own share page for a link: the member writes the post and posts it there. */
export const linkedinShareUrl = (link: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`;

export function JourneyInvite() {
  const c = useApp();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<PeerFindResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<PeerFind | null>(null);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const findId = useId();
  const mailId = useId();
  // Invite by email (fresh-eyes invite-friend-1): the member types their friend's address, and the invite opens in their
  // own mail, ready to send. Merlin keeps nothing of the address and sends nothing.
  const [mail, setMail] = useState("");
  const mailOk = EMAIL_RE.test(mail.trim());
  const [mailNote, setMailNote] = useState<GrowNote | null>(null);
  const [mailSent, setMailSent] = useState<string | null>(null);
  useEffect(() => {
    setMailNote(null);
    setMailSent(null);
    if (!mailOk) return;
    let live = true;
    const timer = setTimeout(() => {
      void loadGrowNote({ email: mail.trim() }).then((r) => live && !("error" in r) && setMailNote(r));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [mail, mailOk]);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const t = q.trim();
  const link = inviteUrl(c.me.inviteCode);
  const message = inviteMessage(c.me.function ?? null, link);
  /** A way was used: the step counts it (on the member's own profile), and the person's row reads Invited. */
  const mark = (who?: string) => {
    if (who) setMarked((m) => new Set([...m, who]));
    void c.act({ type: "journeyMark", what: "invite", ...(who ? { who } : {}) }, { quiet: true, silentError: true });
  };
  const copy = async (text: string, done: string, who?: string) => {
    const ok = await copyText(text);
    toast(ok ? done : "That didn't copy. Select the text and copy it yourself.", !ok);
    if (ok) mark(who);
  };
  /** The link or the message: the button itself says Copied, so nothing sits over the lines around it (invite-friend-2). */
  const copyHere = async (what: "link" | "message") => {
    const ok = await copyText(what === "link" ? link : message);
    if (!ok) return toast("That didn't copy. Select the text and copy it yourself.", true);
    setCopied(what);
    mark();
    setTimeout(() => setCopied((x) => (x === what ? null : x)), 2500);
  };
  useEffect(() => {
    if (t.length < FIND_MIN) return void (setRes(null), setErr(null));
    let live = true;
    const timer = setTimeout(() => {
      void findToInvite(t).then((r) => {
        if (!live) return;
        if ("error" in r) return void (setErr(r.error), setRes(null));
        setErr(null);
        setRes(r);
      });
    }, 220);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [t]);

  return (
    // The sheet sits outside the page, so it carries the new design's scope itself.
    <div className="ui3 u3 jri" data-journey-invite>
      <p className="jri-reward">
        <Ic n="spark" />
        <span>
          When a fractional joins with your link and finishes set-up, you both get <b>{REFERRAL_BONUS} credits</b>.
        </span>
      </p>
      {!c.me.openAll && !c.me.proOpens && (
        <p className="jri-muted" data-warm-opens>
          {WARM_OPENS.invite}
        </p>
      )}

      <section className="jri-part" aria-labelledby={`${mailId}-h`} data-invite-email>
        <h3 className="jri-h" id={`${mailId}-h`}>
          Invite someone you know
        </h3>
        <label className="jri-l" htmlFor={mailId}>
          Their email
        </label>
        <input id={mailId} className="input jri-in" type="email" inputMode="email" placeholder="name@company.com" value={mail} onChange={(e) => setMail(e.target.value)} autoComplete="off" />
        {mailOk && mailNote?.member ? (
          <MemberFound key={mailNote.member.id} m={mailNote.member} />
        ) : mailOk ? (
          <>
            {mailNote && <FavorCard note={mailNote} sent={mailSent} />}
            <div className="jri-acts">
              {mailNote?.canSend && !mailSent && (
                <SendButton
                  onSend={async () => {
                    const r = await sendInvite({ email: mail.trim(), how: "send" });
                    // Joined since the note was drawn: Connect takes the note's place.
                    if (r.member) return setMailNote((n) => n && { ...n, member: r.member });
                    if (r.error) return toast(r.error, true);
                    setMailSent(r.message);
                    mark();
                  }}
                />
              )}
              <a
                className={`m-btn ${mailNote?.canSend && !mailSent ? "m-btn-secondary" : "m-btn-primary"}`}
                href={gmailLink(mail.trim(), "Join me on Merlin", message) ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                data-invite-gmail
                onClick={() => {
                  void trySave(toast, () => sendInvite({ email: mail.trim(), how: "gmail" }));
                  mark();
                }}
              >
                Open in Gmail
              </a>
              <a className="m-btn m-btn-secondary" href={`mailto:${encodeURIComponent(mail.trim())}?subject=${encodeURIComponent("Join me on Merlin")}&body=${encodeURIComponent(message)}`} data-invite-mailto onClick={() => mark()}>
                Other mail app
              </a>
            </div>
            {mailNote && !mailNote.canSend && mailNote.why && <p className="jri-muted">{mailNote.why}</p>}
          </>
        ) : (
          <p className="jri-muted" data-invite-email-hint>
            {mail.trim() ? "That doesn't look like an email yet, like pat@company.com." : "Type their email. You see the note before anything goes."}
          </p>
        )}
      </section>

      <section className="jri-part" aria-labelledby={`${findId}-h`}>
        <h3 className="jri-h" id={`${findId}-h`}>
          Already on Merlin&apos;s list? Find them by name
        </h3>
        {pick ? (
          <PickedInvite who={pick} marked={marked.has(pick.id)} onCopy={(text) => void copy(text, `Invite copied. Paste it in a message to ${pick.first}.`, pick.id)} onUsed={() => mark(pick.id)} onBack={() => setPick(null)} />
        ) : (
          <>
            <label className="jri-l" htmlFor={findId}>
              Their name
            </label>
            <input id={findId} className="input jri-in" type="search" placeholder="Type a fractional's name" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            {!t ? null : t.length < FIND_MIN ? (
              <p className="jri-muted">Type {FIND_MIN} letters or more.</p>
            ) : err ? (
              <p className="jri-err" role="alert">
                {err}
              </p>
            ) : !res ? (
              <p className="jri-muted" role="status">
                Searching…
              </p>
            ) : !res.results.length ? (
              // Not on file is not a mistake: invite them by email instead (invite-friend-1).
              <p className="jri-muted" role="status" data-find-none>
                {t} isn&apos;t on Merlin&apos;s list yet. Invite them by email above, or copy your link below.
              </p>
            ) : (
              <ul className="jri-found" aria-label="Fractionals found">
                {res.results.map((p) => (
                  <li key={p.id} className="jri-row" data-on-merlin={p.onMerlin ? "1" : "0"}>
                    <Av name={p.name} s={40} />
                    <span className="jri-row-t">
                      <b>{p.name}</b>
                      <span>{p.title || p.why}</span>
                    </span>
                    {p.onMerlin && !p.connected ? (
                      <MemberConnect m={p} />
                    ) : p.onMerlin ? (
                      // Where the member stands with them, as the Fractionals directory says it: "Connected", the conversation, or "On Merlin already".
                      <span className="jri-chip" data-standing={standingOf(p)}>
                        {standingWords(p, "On Merlin already")}
                      </span>
                    ) : (
                      <button type="button" className="m-btn m-btn-secondary m-btn-sm jri-go" onClick={() => setPick(p)}>
                        {p.invited || marked.has(p.id) ? `Invite ${p.first} again` : `Invite ${p.first}`}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {res?.more && <p className="jri-muted">Type more of the name to narrow it.</p>}
          </>
        )}
      </section>

      <section className="jri-part" aria-labelledby={`${findId}-lh`}>
        <h3 className="jri-h" id={`${findId}-lh`}>
          Your invite link
        </h3>
        <div className="jri-link">
          <input className="input jri-in" readOnly value={link} aria-label="Your invite link" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="m-btn m-btn-primary jri-copy" data-copy-link onClick={() => void copyHere("link")}>
            <Ic n={copied === "link" ? "check" : "copy"} />
            {copied === "link" ? "Copied" : "Copy link"}
          </button>
        </div>
        <div className="jri-acts">
          <a
            className="m-btn m-btn-secondary"
            href={linkedinShareUrl(link)}
            target="_blank"
            rel="noopener noreferrer"
            data-post-linkedin
            onClick={() => {
              // LinkedIn's share page takes the link only: the message is copied too, to paste above it.
              void copyText(message).then((ok) => ok && toast("Your message is copied. Paste it into your post."));
              mark();
            }}
          >
            Post it on LinkedIn
          </a>
          <button type="button" className="m-btn m-btn-secondary" data-copy-message onClick={() => void copyHere("message")}>
            {copied === "message" ? "Copied. Paste it to a fractional you know." : "Copy a ready message with the link"}
          </button>
        </div>
        <p className="jri-muted">You send this yourself.</p>
      </section>
    </div>
  );
}

/** One fractional picked from the search: the note to them with the member's link, and the ways to send it. */
function PickedInvite({ who, marked, onCopy, onUsed, onBack }: { who: PeerFind; marked: boolean; onCopy: (text: string) => void; onUsed: () => void; onBack: () => void }) {
  const toast = useToast();
  const [to, setTo] = useState<JoinInvite | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [favor, setFavor] = useState<GrowNote | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  /** On Merlin already, found by the send: Connect takes the place of every way to invite. */
  const [member, setMember] = useState<MemberSeen | null>(null);
  const noteId = useId();
  useEffect(() => {
    let live = true;
    void loadJoinInvite(who.id).then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setTo(r);
      setNote(r.note);
    });
    void loadGrowNote({ who: who.id }).then((r) => live && !("error" in r) && setFavor(r));
    return () => {
      live = false;
    };
  }, [who.id]);
  const link = to ? `${window.location.origin}${to.link}` : "";
  const text = inviteText(note, link);
  const gmail = to?.to ? gmailLink(to.to, "Join me on Merlin", text) : null;
  const li = linkedinGo({ link: to?.profile, name: who.name, company: to?.company });
  /** No address anywhere: the member adds one, and Merlin sends it. */
  const asks = !!favor?.connect?.ask;
  return (
    <div className="jri-pick" data-invite-pick>
      <div className="jri-row jri-row-on">
        <Av name={who.name} s={40} />
        <span className="jri-row-t">
          <b>{who.name}</b>
          <span>{marked || who.invited ? "Invited" : who.title || who.why}</span>
        </span>
      </div>
      {member ? (
        <MemberFound m={member} />
      ) : err ? (
        <p className="jri-err" role="alert">
          {err}
        </p>
      ) : !to ? (
        <p className="jri-muted" role="status">
          Getting your invite ready…
        </p>
      ) : (
        <>
          {favor?.canSend && (
            <>
              <FavorCard note={favor} sent={sent} />
              {!sent && (
                <div className="jri-acts">
                  <SendButton
                    onSend={async () => {
                      setSendErr(null);
                      const r = await sendInvite({ who: who.id, how: "send" });
                      if (r.member) return setMember(r.member);
                      if (r.error) return setSendErr(r.error);
                      setSent(r.message);
                      onUsed();
                    }}
                  />
                </div>
              )}
              {sendErr && (
                <p className="jri-err" role="alert">
                  {sendErr}
                </p>
              )}
              <p className="jri-l">Or send it yourself</p>
            </>
          )}
          {asks && !sent && (
            <>
              <EmailInvite t={{ who: who.id }} name={who.name} note={favor} onDone={(d) => (setSent(d.words), onUsed())} />
              <p className="jri-l">Or send it yourself</p>
            </>
          )}
          {asks && sent && (
            <p className="jri-favor-sent" role="status">
              <Ic n="check" />
              {sent}
            </p>
          )}
          <label className="jri-l" htmlFor={noteId}>
            Your note to {to.first}
          </label>
          <textarea id={noteId} className="input jri-note" rows={5} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} />
          <p className="jri-muted">Your invite link goes at the end. It claims {to.company ? `their seat at ${to.company}` : "their seat"} with your invite.</p>
          <div className="jri-acts">
            <button
              type="button"
              className={`m-btn ${favor?.canSend || asks ? "m-btn-secondary" : "m-btn-primary"}`}
              data-copy-invite
              onClick={() => {
                void trySave(toast, () => sendInvite({ who: who.id, how: "copy" }));
                onCopy(text);
              }}
            >
              <Ic n="copy" />
              Copy invite
            </button>
            <LinkedInInvite t={{ who: who.id }} name={who.name} text={text} go={li} onSent={onUsed} className="m-btn m-btn-secondary" />
            {gmail && (
              <a
                className="m-btn m-btn-secondary"
                href={gmail}
                target="_blank"
                rel="noopener noreferrer"
                data-open-gmail
                onClick={() => {
                  void trySave(toast, () => sendInvite({ who: who.id, how: "gmail" }));
                  onUsed();
                }}
              >
                Open in Gmail
              </a>
            )}
          </div>
        </>
      )}
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onBack}>
        <Ic n="back" />
        Back to search
      </button>
    </div>
  );
}

/** The note Merlin would send, as the person will read it: who it is from, the subject, and the words. */
export function FavorCard({ note, sent }: { note: GrowNote; sent?: string | null }) {
  const m = note.mail;
  return (
    <div className="jri-favor" data-favor-note>
      <p className="jri-favor-from">
        <b>From</b> {m.from}
      </p>
      <p className="jri-favor-subj">{m.subject}</p>
      {m.title && <p className="jri-favor-foot">{m.title}</p>}
      {m.line && <p className="jri-favor-why">{m.line}</p>}
      {sent && (
        <p className="jri-favor-sent" role="status">
          <Ic n="check" />
          {sent}
        </p>
      )}
    </div>
  );
}

/** Send: Merlin emails the note above, once. The button holds while it goes. */
function SendButton({ onSend }: { onSend: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="m-btn m-btn-primary"
      data-invite-send
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void onSend().finally(() => setBusy(false));
      }}
    >
      <Ic n="send" />
      {busy ? "Sending…" : "Send"}
    </button>
  );
}
