"use client";

/**
 * Invite a fractional, on Community > Fractionals (owner, Dec 16: "Why doesn't Invite a fractional give me a way to search
 * for who I want to invite, or add an email for someone who is not (or is)?").
 *
 * One field, "Name or email":
 *  - a name suggests as you type every fractional Merlin knows (lib/peers.ts joinFind): someone on Merlin is never an
 *    invite. Their line says where the member stands with them, as the Fractionals directory says it (lib/peersCore.ts
 *    standingOf): "Connected" with Message, their conversation with Message, else "Already on Merlin" with Connect.
 *    Someone not on Merlin is added to the list.
 *  - an email works too: an address that belongs to a member says who it is, the same way (lib/grow.ts growNote member).
 *  - an added person Merlin holds an address for is invited without that address ever reaching the page; with none,
 *    the row asks for "Their email". The member can always type a different one.
 * Several people go on the list, the invite shows as they will read it, and nothing goes until the member taps Send.
 * Each send is the existing invite (lib/grow.ts grow.invite), with its limits, opt-outs and records as they are; a
 * limit is said on the row it stops, at that moment.
 *
 * Who to suggest and how to invite go through `inviteApi` alone, so another source of people can be swapped in.
 */
import { useEffect, useId, useRef, useState } from "react";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FIND_MIN, nameTokensOk, standingOf, standingWords, type PeerFind } from "@/lib/peersCore";
import type { GrowNote } from "@/lib/grow";
import { ONE_DAILY } from "@/lib/growCore";
import { useApp } from "../../../shell/pages";
import { ConnectButton } from "../../../Messages";
import { copyText } from "../../../hooks";
import { inviteUrl } from "../../../earnBack";
import { findToInvite } from "../../../peersStore";
import { loadGrowNote, sendInvite } from "../../../growStore";
import { FavorCard } from "../../JourneyInvite";
import type { MemberSeen } from "@/lib/growMine";
import { KEEP_WORDS, LinkedInInvite, MemberConnect, SHARE_WORDS, WrongEmail } from "../../../InviteOne";
import { Av } from "../parts";
import { WIc } from "../icons";
import "../../journey.css";

/** The one place the sheet reads who to suggest and sends invites. */
export const inviteApi = {
  find: findToInvite,
  note: loadGrowNote,
  send: sendInvite,
};

/** An address that can take mail: something@something.tld, nothing else checked. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** The most people on one send: the day's own limit for invites Merlin sends (lib/growCore.ts ONE_DAILY). */
export const INVITE_LIST_MAX = Math.min(10, ONE_DAILY);
/** Someone on Merlin who is not connected with the member and has no conversation yet. */
const ALREADY = "Already on Merlin";

type Invitee = {
  key: string;
  /** A fractional from the search ("r:<record>"), or none for a typed address. */
  who: string | null;
  name: string | null;
  title: string;
  /** An address the member typed: theirs to see. One Merlin holds is never here. */
  email: string;
  note: GrowNote | null;
  state: "ready" | "sending" | "sent" | "failed";
  said: string | null;
  /** On Merlin already, found by the send: Connect on the row. */
  member?: MemberSeen;
  /** Just sent to a typed address: "Wrong email?" corrects it. */
  fix?: string;
};

const firstWord = (n: string | null | undefined) => (n ?? "").trim().split(/\s+/)[0] || "";

/** Someone ticked on a list (RN_COMM3): "r:<record>", as the search gives them. */
export interface Picked {
  who: string;
  name: string;
  title: string;
}

/** `picks`: the people ticked, already on the list. The sheet then is who it goes to, what they get, and Send. */
export function InviteSheetBody({ picks, onSent, onDone }: { picks?: Picked[]; /** Their invite went. */ onSent?: (who: string) => void; onDone?: () => void } = {}) {
  const c = useApp();
  const [text, setText] = useState("");
  const [found, setFound] = useState<PeerFind[] | null>(null);
  /** The search the list above answers: a longer one narrows it at once (every typed word starts a different word of the name), before the next answer lands. */
  const [foundFor, setFoundFor] = useState("");
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mailNote, setMailNote] = useState<GrowNote | null>(null);
  const [list, setList] = useState<Invitee[]>(() => (picks ?? []).slice(0, INVITE_LIST_MAX).map((p) => ({ key: `w:${p.who}`, who: p.who, name: p.name, title: p.title, email: "", note: null, state: "ready", said: null })));
  const [sending, setSending] = useState(false);
  /** Taps that land while a send or an add is going are ignored at once, before the screen has redrawn. */
  const going = useRef(false);
  const [copied, setCopied] = useState(false);
  const fieldId = useId();
  const box = useRef<HTMLInputElement>(null);
  const t = text.trim();
  const isMail = t.includes("@");
  const mailOk = isMail && EMAIL_RE.test(t);
  const full = list.filter((x) => x.state !== "sent").length >= INVITE_LIST_MAX;
  const myFirst = firstWord(c.me.name);
  const shown = found && !isMail && t.length >= FIND_MIN ? found.filter((p) => nameTokensOk(p.name, t)) : found;

  // A name: every fractional Merlin knows, as you type.
  useEffect(() => {
    setErr(null);
    if (isMail || t.length < FIND_MIN) return void (setFound(null), setMore(false));
    let live = true;
    const timer = setTimeout(() => {
      void inviteApi.find(t).then((r) => {
        if (!live) return;
        if ("error" in r) return void (setErr(r.error), setFound(null));
        setFound(r.results);
        setFoundFor(t);
        setMore(r.more);
      });
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [t, isMail]);
  // An email: who it is, when Merlin knows.
  useEffect(() => {
    setMailNote(null);
    if (!mailOk) return;
    let live = true;
    const timer = setTimeout(() => void inviteApi.note({ email: t }).then((r) => live && !("error" in r) && setMailNote(r)), 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [t, mailOk]);

  const patch = (key: string, p: Partial<Invitee>) => setList((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const added = useRef(new Set<string>());
  // The people ticked on the list: how each can be invited, asked once.
  useEffect(() => {
    for (const p of (picks ?? []).slice(0, INVITE_LIST_MAX)) void inviteApi.note({ who: p.who }).then((r) => patch(`w:${p.who}`, "error" in r ? { said: r.error } : { note: r }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const addWho = (p: PeerFind) => {
    if (full || added.current.has(p.id) || list.some((x) => x.who === p.id)) return;
    added.current.add(p.id);
    const key = `w:${p.id}`;
    setList((l) => [...l, { key, who: p.id, name: p.name, title: p.title || (p.fn ? `Fractional ${p.fn} leader` : ""), email: "", note: null, state: "ready", said: null }]);
    void inviteApi.note({ who: p.id }).then((r) => patch(key, "error" in r ? { said: r.error } : { note: r }));
    setText("");
    box.current?.focus();
  };
  const addMail = () => {
    if (!mailOk || full || list.some((x) => !x.who && x.email.toLowerCase() === t.toLowerCase())) return;
    const key = `e:${t.toLowerCase()}`;
    setList((l) => [...l, { key, who: null, name: null, title: "", email: t, note: mailNote, state: "ready", said: null }]);
    if (!mailNote) void inviteApi.note({ email: t }).then((r) => patch(key, "error" in r ? { said: r.error } : { note: r }));
    setText("");
    box.current?.focus();
  };
  /** Ready to send: an address the member typed, or one Merlin holds (Send is offered), and nothing that stops it. */
  const ready = (x: Invitee) => x.state === "ready" && (x.who ? !!x.email.trim() ? EMAIL_RE.test(x.email.trim()) : !!x.note?.canSend : !!x.note?.canSend);
  const needsMail = (x: Invitee) => !!x.who && !x.note?.canSend && !x.email.trim();
  const waiting = list.filter((x) => x.state === "ready");
  const toSend = waiting.filter(ready);
  const sentCount = list.filter((x) => x.state === "sent").length;
  /** Every row has gone: say so plainly and offer the next step, instead of a Send button that can do nothing. */
  const allDone = sentCount > 0 && !sending && list.every((x) => x.state === "sent" || x.state === "failed");
  const another = () => {
    setList((l) => l.filter((x) => x.state === "failed"));
    for (const x of list) if (x.state === "sent" && x.who) added.current.delete(x.who);
    setText("");
    box.current?.focus();
  };
  const send = async () => {
    if (going.current) return;
    going.current = true;
    setSending(true);
    for (const x of toSend) {
      patch(x.key, { state: "sending", said: null });
      const r = await inviteApi.send(x.who ? { who: x.who, ...(x.email.trim() ? { email: x.email.trim(), ...(x.note?.shares ? { share: true } : {}) } : {}), how: "send" } : { email: x.email, how: "send" });
      patch(x.key, r.error ? { state: "failed", said: r.error, member: r.member } : { state: "sent", said: r.message || "Sent.", ...(r.fix && r.id ? { fix: r.id } : {}) });
      if (!r.error && x.who) onSent?.(x.who);
      if (!r.error) void c.act({ type: "journeyMark", what: "invite", ...(x.who ? { who: x.who } : {}) }, { quiet: true, silentError: true });
    }
    setSending(false);
    going.current = false;
  };
  const preview = list.find((x) => x.note && x.state !== "sent")?.note ?? null;
  const link = inviteUrl(c.me.inviteCode);

  return (
    <div className="ui3 u3 jri ivs" data-invite-sheet>
      <p className="jri-reward">
        <WIc n="spark" />
        <span>
          When they join and finish set-up, you both get <b>{REFERRAL_BONUS} credits</b>.
        </span>
      </p>
      {!picks && <div className="ivs-field">
        <label className="jri-l" htmlFor={fieldId}>
          Name or email
        </label>
        <input
          ref={box}
          id={fieldId}
          data-invite-find
          className="input jri-in"
          type="text"
          inputMode={isMail ? "email" : "text"}
          autoComplete="off"
          placeholder="Pat Rivera or pat@company.com"
          value={text}
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (mailOk && !mailNote?.member) addMail();
            else if (shown?.length === 1 && !shown[0].onMerlin) addWho(shown[0]);
          }}
        />
        {full ? (
          <p className="jri-muted" role="status" data-invite-full>
            Up to {INVITE_LIST_MAX} people at a time. Send these first.
          </p>
        ) : !t ? (
          <p className="jri-muted">Type a fractional&apos;s name, or the email of anyone you want on Merlin.</p>
        ) : isMail ? (
          !mailOk ? (
            <p className="jri-muted" data-invite-email-hint>
              Finish the email, like pat@company.com.
            </p>
          ) : !mailNote ? (
            <p className="jri-muted" role="status">
              Checking…
            </p>
          ) : mailNote.member ? (
            <ul className="jri-found" aria-label="On Merlin">
              <li className="jri-row" data-on-merlin="1" data-standing={standingOf(mailNote.member)}>
                <Av name={mailNote.member.name} s={40} />
                <span className="jri-row-t">
                  <b>{mailNote.member.name}</b>
                  <span>{standingWords(mailNote.member, ALREADY)}</span>
                </span>
                <MemberAct m={mailNote.member} />
              </li>
            </ul>
          ) : (
            <ul className="jri-found" aria-label="Invite by email">
              <li className="jri-row" data-on-merlin="0">
                <Av name={t} s={40} />
                <span className="jri-row-t">
                  <b>{t}</b>
                  <span>{mailNote.why ?? "Not on Merlin yet"}</span>
                </span>
                <button type="button" className="m-btn m-btn-secondary m-btn-sm jri-go" data-invite-add disabled={!!mailNote.why} onClick={addMail}>
                  Add
                </button>
              </li>
            </ul>
          )
        ) : t.length < FIND_MIN ? (
          <p className="jri-muted">Type {FIND_MIN} letters or more.</p>
        ) : err ? (
          <p className="jri-err" role="alert">
            {err}
          </p>
        ) : !shown || (!shown.length && foundFor !== t) ? (
          <p className="jri-muted" role="status">
            Searching…
          </p>
        ) : !shown.length ? (
          <p className="jri-muted" role="status" data-find-none>
            No fractional named {t} on Merlin&apos;s list. Type their email to invite them.
          </p>
        ) : (
          <ul className="jri-found" aria-label="Fractionals found" data-invite-found>
            {shown.map((p) => {
              const on = list.some((x) => x.who === p.id);
              return (
                <li key={p.id} className="jri-row" data-on-merlin={p.onMerlin ? "1" : "0"} {...(p.onMerlin ? { "data-standing": standingOf(p) } : {})}>
                  <Av name={p.name} s={40} />
                  <span className="jri-row-t">
                    <b>{p.name}</b>
                    <span>{p.onMerlin ? standingWords(p, ALREADY) : [p.title, p.invited ? "Invited before" : ""].filter(Boolean).join(" · ") || p.why}</span>
                  </span>
                  {p.onMerlin ? (
                    <MemberAct m={p} />
                  ) : (
                    <button type="button" className="m-btn m-btn-secondary m-btn-sm jri-go" data-invite-add disabled={on || full} onClick={() => addWho(p)}>
                      {on ? "Added" : "Add"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!isMail && more && <p className="jri-muted">Type more of the name to narrow it.</p>}
      </div>}

      {list.length > 0 && (
        <section className="jri-part" aria-label="People to invite" data-invite-list>
          <h3 className="jri-h">To invite ({list.length})</h3>
          <ul className="jri-found ivs-list">
            {list.map((x) => (
              <li key={x.key} className="jri-row ivs-row" data-invite-row={x.state}>
                <Av name={x.name ?? x.email} s={36} />
                <span className="jri-row-t">
                  <b>{x.name ?? x.email}</b>
                  <span>
                    {x.state === "sent" || x.state === "failed"
                      ? x.said
                      : x.state === "sending"
                        ? "Sending…"
                        : x.said ?? (!x.note ? "Getting it ready…" : x.who ? (x.email.trim() ? "To the email you typed" : x.note.canSend ? "Merlin has their email. It stays private." : x.note.why ?? "Merlin needs their email") : x.note.why ?? "To the email you typed")}
                  </span>
                </span>
                {x.member && <MemberConnect m={x.member} named />}
                {x.fix && <span className="ivs-fix"><WrongEmail id={x.fix} name={x.name ?? "them"} /></span>}
                {x.state === "ready" && (
                  <button type="button" className="m-iconbtn sm plain" aria-label={`Remove ${x.name ?? x.email}`} onClick={() => (x.who && added.current.delete(x.who), setList((l) => l.filter((y) => y.key !== x.key)))}>
                    <WIc n="x" />
                  </button>
                )}
                {x.who && x.state === "ready" && x.note && (needsMail(x) || x.email !== "" || x.note.canSend) && (
                  <MailFor x={x} needs={needsMail(x)} set={(email) => patch(x.key, { email })} />
                )}
                {x.who && x.state === "ready" && x.note?.connect?.ask && (
                  <LinkedInInvite t={{ who: x.who }} name={x.name ?? "them"} note={x.note} onSent={() => patch(x.key, { state: "sent", said: "Sent on LinkedIn." })} />
                )}
              </li>
            ))}
          </ul>
          {preview && (
            <div className="ivs-preview" data-invite-preview>
              <p className="jri-l">What they get</p>
              {preview.connect ? (
                <div className="jri-favor" data-favor-note>
                  <p className="jri-favor-from">
                    <b>From</b> {c.me.name} via Merlin
                  </p>
                  <p className="jri-favor-subj">{preview.connect.subject}</p>
                  <p>{preview.note}</p>
                  {preview.connect.reason && <p className="jri-favor-why">{preview.connect.reason}</p>}
                </div>
              ) : (
                <FavorCard note={preview} />
              )}
              <span className="ivs-cta" aria-hidden>
                {myFirst ? `Accept ${myFirst}'s invite` : "Accept the invite"}
              </span>
            </div>
          )}
          {list.every((x) => x.member) ? null : allDone ? (
            <div className="jri-acts ivs-done" role="status" data-invite-done>
              <p className="ivs-done-h">
                <WIc n="check" />
                {sentCount === 1 ? "Invite sent." : `${sentCount} invites sent.`}
              </p>
              {picks ? (
                <button type="button" className="m-btn m-btn-secondary" data-invite-close onClick={onDone}>
                  Done
                </button>
              ) : (
                <button type="button" className="m-btn m-btn-secondary" data-invite-another onClick={another}>
                  Invite someone else
                </button>
              )}
            </div>
          ) : (
          <div className="jri-acts">
            <button type="button" className="m-btn m-btn-primary" data-invite-send disabled={!toSend.length || sending} onClick={() => void send()}>
              <WIc n="send" />
              {sending ? "Sending…" : toSend.length > 1 ? `Send ${toSend.length} invites` : "Send"}
            </button>
          </div>
          )}
          {waiting.length > toSend.length && !sending && <p className="jri-muted">Add an email for each person marked, then Send.</p>}
        </section>
      )}

      {!picks && <section className="jri-part" aria-label="Your invite link">
        <h3 className="jri-h">Or share your link</h3>
        <div className="jri-link">
          <input className="input jri-in" readOnly value={link} aria-label="Your invite link" onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="m-btn m-btn-secondary jri-copy"
            data-copy-link
            onClick={() =>
              void copyText(link).then((ok) => {
                if (!ok) return;
                setCopied(true);
                void c.act({ type: "journeyMark", what: "invite" }, { quiet: true, silentError: true });
                setTimeout(() => setCopied(false), 2500);
              })
            }
          >
            <WIc n={copied ? "check" : "copy"} />
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </section>}
    </div>
  );
}

/**
 * Someone on Merlin, on a row: never an invite. Connected, Message (their conversation when there is one); else Connect, in
 * one tap and on Merlin only (InviteOne.tsx MemberConnect).
 */
function MemberAct({ m }: { m: { id: string; name: string; first: string; connected?: true; asked?: true; thread?: { id: string } | null; tie?: string } }) {
  if (!m.connected) return <MemberConnect key={m.id} m={{ id: m.id, name: m.name, first: m.first, ...(m.asked ? { asked: m.asked } : {}) }} />;
  return (
    <ConnectButton
      member={{ id: m.id, first: m.first }}
      conversationId={m.thread?.id ?? null}
      label="Message"
      className="m-btn m-btn-secondary m-btn-sm jri-go"
      tie={m.tie ?? null}
      over
    />
  );
}

/** Their email, on a row: asked for when Merlin has none, and always open to a different one. */
function MailFor({ x, needs, set }: { x: Invitee; needs: boolean; set: (email: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(needs);
  const bad = !!x.email.trim() && !EMAIL_RE.test(x.email.trim());
  if (!open)
    return (
      <button type="button" className="w-link ivs-other" onClick={() => setOpen(true)}>
        Use a different email
      </button>
    );
  return (
    <span className="ivs-mail">
      <label htmlFor={id} className="jri-l">
        {firstWord(x.name) ? `${firstWord(x.name)}'s email` : "Their email"}
      </label>
      <input id={id} className="input jri-in" type="email" inputMode="email" autoComplete="off" placeholder="pat@company.com" value={x.email} onChange={(e) => set(e.target.value)} aria-invalid={bad} data-invite-mail />
      {bad ? <span className="jri-err">Like pat@company.com.</span> : x.note?.connect?.ask && <span className="iv1-why">{x.note.shares ? SHARE_WORDS : KEEP_WORDS}</span>}
    </span>
  );
}
