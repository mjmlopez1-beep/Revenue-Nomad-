"use client";

/**
 * The journey's community step (app/post/journey.ts "invite"), in the sheet Home's "Invite a fractional" opens.
 * Owner's beta notes (2026-12-04): "Share it" opened the phone's share list and "Email it" seemed to do nothing,
 * so it is two plain parts now:
 *
 *  1. Find a fractional you know, by name: the same people Team up and Refer it find (lib/peers.ts joinFind),
 *     members on Merlin (On Merlin already) and fractionals not on it yet. For one of those: Copy invite, Find
 *     them on LinkedIn (the invite copied first), and Open in Gmail only when their address is known to the
 *     member (it goes into the Gmail link, never on screen).
 *  2. Your invite link: Copy, Post it on LinkedIn (LinkedIn's own share page with the link) and Copy the message.
 *
 * The reward is said plainly where it applies. Merlin sends nothing: every way is the member's own tap, and each
 * one counts for the step (the journeyMark action, kept on their profile), never just opening the sheet.
 */
import { useEffect, useId, useState } from "react";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FIND_MIN, inviteText, type JoinInvite, type PeerFind, type PeerFindResult } from "@/lib/peersCore";
import { gmailLink } from "@/lib/moveNote";
import { useToast } from "../../ui/shared";
import { noEmailWords } from "../NoEmail";
import { useApp } from "../shell/pages";
import { copyText } from "../hooks";
import { inviteMessage, inviteUrl } from "../earnBack";
import { findToInvite, loadJoinInvite } from "../peersStore";
import { Ic } from "./icons";
import { Av } from "./parts";
import "./journey.css";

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
          When a fractional joins with your link and adds their first fact, you both get <b>{REFERRAL_BONUS} credits</b>.
        </span>
      </p>

      <section className="jri-part" aria-labelledby={`${findId}-h`}>
        <h3 className="jri-h" id={`${findId}-h`}>
          Invite someone you know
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
              <p className="jri-muted" role="status">
                No fractional by that name on file. Send them your invite link below.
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
                    {p.onMerlin ? (
                      <span className="jri-chip">On Merlin already</span>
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
          <button type="button" className="m-btn m-btn-primary jri-copy" data-copy-link onClick={() => void copy(link, "Link copied. Paste it anywhere you talk to fractionals.")}>
            <Ic n="copy" />
            Copy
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
              void copyText(message).then((ok) => ok && toast("The message is copied too. Paste it into your post."));
              mark();
            }}
          >
            Post it on LinkedIn
          </a>
          <button type="button" className="m-btn m-btn-secondary" data-copy-message onClick={() => void copy(message, "Message copied. Paste it to a fractional you know.")}>
            Copy the message
          </button>
        </div>
        <p className="jri-muted">Merlin sends nothing. Only you send it.</p>
      </section>
    </div>
  );
}

/** One fractional picked from the search: the note to them with the member's link, and the ways to send it. */
function PickedInvite({ who, marked, onCopy, onUsed, onBack }: { who: PeerFind; marked: boolean; onCopy: (text: string) => void; onUsed: () => void; onBack: () => void }) {
  const [to, setTo] = useState<JoinInvite | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const noteId = useId();
  useEffect(() => {
    let live = true;
    void loadJoinInvite(who.id).then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setTo(r);
      setNote(r.note);
    });
    return () => {
      live = false;
    };
  }, [who.id]);
  const link = to ? `${window.location.origin}${to.link}` : "";
  const text = inviteText(note, link);
  const gmail = to?.to ? gmailLink(to.to, "Join me on Merlin", text) : null;
  const li = to?.profile && /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\//i.test(to.profile) ? to.profile : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([who.name, to?.company].filter(Boolean).join(" "))}`;
  return (
    <div className="jri-pick" data-invite-pick>
      <div className="jri-row jri-row-on">
        <Av name={who.name} s={40} />
        <span className="jri-row-t">
          <b>{who.name}</b>
          <span>{marked || who.invited ? "Invited" : who.title || who.why}</span>
        </span>
      </div>
      {err ? (
        <p className="jri-err" role="alert">
          {err}
        </p>
      ) : !to ? (
        <p className="jri-muted" role="status">
          Getting your invite ready…
        </p>
      ) : (
        <>
          <label className="jri-l" htmlFor={noteId}>
            Your note to {to.first}
          </label>
          <textarea id={noteId} className="input jri-note" rows={5} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} />
          <p className="jri-muted">Your invite link goes at the end. It claims {to.company ? `their seat at ${to.company}` : "their seat"} with your invite.</p>
          <div className="jri-acts">
            <button type="button" className="m-btn m-btn-primary" data-copy-invite onClick={() => onCopy(text)}>
              <Ic n="copy" />
              Copy invite
            </button>
            <a
              className="m-btn m-btn-secondary"
              href={li}
              target="_blank"
              rel="noopener noreferrer"
              data-find-linkedin
              onClick={() => void copyText(text).then((ok) => ok && onUsed())}
              title={`Copies your invite and opens ${to.profile ? `${to.first}'s LinkedIn` : `a LinkedIn search for ${to.name}`}. Nothing is sent.`}
            >
              Find {to.first} on LinkedIn
            </a>
            {gmail && (
              <a className="m-btn m-btn-secondary" href={gmail} target="_blank" rel="noopener noreferrer" data-open-gmail onClick={onUsed}>
                Open in Gmail
              </a>
            )}
          </div>
          {!gmail && <p className="jri-muted" role="status">{noEmailWords(to.first)} Copy the invite, or find them on LinkedIn and paste it there.</p>}
        </>
      )}
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onBack}>
        <Ic n="back" />
        Back to search
      </button>
    </div>
  );
}
