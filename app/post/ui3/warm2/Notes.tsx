"use client";

/**
 * Every note Warm paths opens, in one sheet: a message or a request on Merlin, an email from the member's own Gmail (lib/send,
 * only while RN_SEND is on), or a note they send from their own mail. Nothing goes out without their tap, and a note they send
 * themselves counts only when they say it went.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { askNote, catchupNote, congratsNote, connectNote, coSay, dayWords, helloNote, meetNote, offerNote, type OpenAsk, type W2Co, type W2Help, type W2Way, type W2Who } from "@/lib/paths/warm2Core";
import { gmailLink, mailtoLink } from "@/lib/moveNote";
import { useToast } from "../../../ui/shared";
import { trySave } from "../../../ui/tryAgain";
import { BrandLogo } from "../../../ui/BrandLogo";
import { copyText } from "../../hooks";
import { inviteUrl } from "../../earnBack";
import { sendInvite } from "../../growStore";
import { HowThis } from "../../HowThis";
import { NoEmail, noEmailWords } from "../../NoEmail";
import { useHeldEmail, useRecipientEmail } from "../../recipient";
import { draftOpen } from "../../journey";
import { draftKey, useApprove } from "../../send/Send";
import { useSend } from "../../send/sendStore";
import { SENT_NOT_YET, SENT_YES, SubjectBox, sentHead, useSentAsk } from "../../SentAsk";
import { useKnown } from "../../network/usePaths";
import { wayPost } from "../../network/useWays";
import { useApp } from "../../shell/pages";
import { SameCard } from "../CompanyPeople";
import { nameKey } from "../coIntel";
import { useLayer } from "../../ui";
import { keepWay, markWay } from "../askRoute";
import { Ic } from "../icons";
import { NextStepSheet } from "../NextStepSheet";
import { staleW2 } from "./data";

export interface Job {
  kind: "ask" | "peer" | "connect" | "note" | "catchup" | "invite" | "offer" | "follow";
  who: W2Who;
  way?: W2Way | null;
  co?: W2Co | null;
  help?: W2Help | null;
  /** The company they just joined. */
  joined?: string | null;
}

export function Sheet({ tab, title, onClose, children }: { tab: string; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayer(ref, { onEscape: onClose, tab: "trap", first: (r) => r.querySelector<HTMLElement>("h2") });
  return (
    <div className="m-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet w2-sheet" role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="w2-sheet-h">
          <p className="w2-tab">{tab}</p>
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <h2 className="m-h2" id={id} tabIndex={-1}>
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

/**
 * One of the member's own contacts has exactly this person's name, and Merlin has no email for them: "Is this your contact?",
 * the question the company page asks (lib/paths/same.ts), in place of a note with nowhere to go.
 */
export function useSame(who: W2Who | null): ReactNode {
  const known = useKnown().known;
  const ask = !who || who.email ? null : known?.asks?.find((a) => nameKey(a.name) === nameKey(who.name));
  if (!ask || !who) return null;
  return (
    <div data-w2-same>
      <SameCard ask={ask} seat={ask.seats[0]} who={who.first} onSaid={staleW2} />
    </div>
  );
}

/** What the member wrote, kept for the visit: closing a sheet never loses their words. */
const drafts = new Map<string, { subject: string; body: string }>();
const firstWord = (n: string) => n.trim().split(/\s+/)[0] ?? "";

export function startOf(j: Job, me: { name: string; title: string | null }): { subject: string; body: string } {
  const f = j.who.first;
  const sign = firstWord(me.name);
  switch (j.kind) {
    case "connect":
      return { subject: "", body: j.who.rel === "new" ? meetNote(f, sign, me.title, j.help ?? null) : connectNote(f, sign) };
    case "catchup":
      return j.joined ? congratsNote(f, j.joined, sign) : j.who.met ? catchupNote(f, sign) : helloNote(f, sign);
    case "invite":
      return { subject: "Join me on Merlin", body: `Hi ${f},\n\nI use Merlin to find fractional work and warm introductions. Want to join me there?\n\n${sign}` };
    case "offer":
      return { subject: "", body: offerNote(f, j.help?.co?.name ?? "a company you'd like") };
    default:
      return j.way?.note ?? askNote(f, j.co?.name ?? "a company", sign);
  }
}

/** A message to them on Merlin: this sheet sends it. Every other note about a company opens in the one window every page has. */
const onMerlinJob = ({ kind, who }: Job) => !!who.member && (kind === "ask" || kind === "peer" || kind === "connect" || kind === "offer" || (kind === "catchup" && who.rel === "connected"));
const aboutCo = (j: Job) => (j.kind === "ask" || j.kind === "note" || j.kind === "peer") && !!j.co && !!j.way;
/** Someone the member asked about another company, who has not answered yet. */
const openAsk = (j: Job) => (aboutCo(j) && j.kind !== "peer" && j.who.asked && j.who.asked.company !== j.co!.id ? j.who.asked : null);

/** What a tap on Warm Paths opens: Home's own note window (NextStepSheet.tsx) for a note about a company, the same words and the same draft; a message on Merlin, a hello or an invite in this page's own sheet. */
export function JobSheet({ job, onClose, onOther }: { job: Job; onClose: () => void; onOther?: () => void }) {
  const c = useApp();
  const [anyway, setAnyway] = useState(false);
  const { co, way } = job;
  const follow = job.kind === "follow";
  // The company's ways in no longer list that route: the note opens here, to the person the tap named, never to another.
  const [lost, setLost] = useState(false);
  // Never in touch and not who decides: greeted first, asked for nothing (this page's own hello). The shared window asks for an introduction.
  const shared = follow || (!lost && aboutCo(job) && !!way!.route && !way!.hello && !onMerlinJob(job));
  const asked = follow ? null : openAsk(job);
  const writes = shared && !follow && (!asked || anyway);
  // Day 1's draft step is done the moment the note is open, wherever it opens.
  const marked = useRef(false);
  useEffect(() => {
    if (!writes || marked.current) return;
    marked.current = true;
    if (draftOpen(c.start.journey)) void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
  }, [writes, c]);
  if (asked && !anyway) return <AskedSheet first={job.who.first} asked={asked} onClose={onClose} onOther={onOther} onAnyway={() => setAnyway(true)} />;
  if (shared) return <NextStepSheet id={co?.id ?? job.who.wrote!.co} rec={null} route={follow ? undefined : way!.route} onLost={follow ? undefined : () => setLost(true)} went={follow || !co ? undefined : { yes: () => void keepWay(co.id, way!.route, true).then(staleW2), no: () => void wayPost(co.id, { do: "drop" }).then(staleW2) }} onClose={() => (onClose(), staleW2())} />;
  return <NoteSheet job={job} onClose={onClose} />;
}

/** One ask at a time is kinder, and their call. */
function AskedSheet({ first, asked, onClose, onOther, onAnyway }: { first: string; asked: OpenAsk; onClose: () => void; onOther?: () => void; onAnyway: () => void }) {
  return (
    <Sheet tab="Already asked" title={`${first} hasn't replied to you yet.`} onClose={onClose}>
      <p className="m-sub">{`You asked about ${asked.name ?? "another company"} ${dayWords(asked.at, Date.now())}.`}</p>
      <div className="w2-sheet-b">
        <button
          type="button"
          className="m-btn m-btn-primary"
          onClick={() => {
            onClose();
            onOther?.();
          }}
        >
          See other ways
        </button>
        <button type="button" className="m-btn m-btn-secondary" onClick={onAnyway}>
          Ask anyway
        </button>
      </div>
    </Sheet>
  );
}

function NoteSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const send = useSend();
  const approve = useApprove();
  const { way, co } = job;
  // An email the member adds or unlocks while the note is open becomes its To.
  const found = useRecipientEmail({ given: job.who.email, companyId: co?.id ?? null, name: job.who.name });
  const who = { ...job.who, email: found?.email ?? null };
  const held = useHeldEmail({ companyId: co?.id ?? null, name: who.name });
  const f = who.first;
  const asking = aboutCo(job);
  const onMerlin = onMerlinJob(job);
  const key = `${job.kind}:${who.id}:${co?.id ?? ""}`;
  const [first] = useState(() => drafts.get(key) ?? startOf(job, { name: c.me.name ?? "", title: c.me.title ?? null }));
  const [subject, setSubject] = useState(first.subject);
  const [body, setBody] = useState(first.body);
  useEffect(() => void drafts.set(key, { subject, body }), [key, subject, body]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ tab: string; title: string; line: string | null } | null>(null);
  const [permit, setPermit] = useState(false);
  const [selfSend, setSelfSend] = useState(false);
  const finish = (t: typeof done) => (drafts.delete(key), staleW2(), setDone(t));
  const help = !!way && !way.decides && !way.peer && !way.hello;
  const sentSelf = useSentAsk(async () => {
    drafts.delete(key);
    if (asking) await markWay(toast, co!.id, { id: way!.route, help, to: { name: who.name, role: who.title, ...(who.google ? { google: true } : {}) } }, true);
    else if (job.kind !== "invite") toast("Your note is out.");
    staleW2();
    onClose();
  }, onClose);
  // The member's invite link, under their words: the join page with their code, like every other invite. Never their own sign-in link, which opens their account.
  const link = job.kind === "invite" ? inviteUrl(c.me.inviteCode) : null;
  const full = link ? `${body.trim()}\n\n${link}` : body;

  const say = async () => {
    if (busy) return;
    if (body.trim().length < 2) return setErr("The note is empty.");
    setBusy(true);
    setErr(null);
    const r = await c.act(who.conversation ? { type: "message.send", conversationId: who.conversation, text: body.trim() } : { type: "message.connect", memberId: who.member!, text: body.trim() }, { quiet: true, silentError: true });
    if (!r.ok) {
      setBusy(false);
      return setErr(r.message || "That didn't go through. Try again.");
    }
    if (asking) await trySave(toast, () => keepWay(co!.id, way!.route, true));
    setBusy(false);
    finish(
      job.kind === "connect"
        ? { tab: "Request sent", title: `${f} has your request.`, line: co?.name ? `You can ask about ${co.name} once you're connected.` : null }
        : { tab: "Sent", title: `${f} has your message.`, line: null },
    );
  };
  const mail = send.on && !!who.email && !selfSend && !onMerlin;
  const goMail = async () => {
    // Asked once: this sheet, then Google's page. A member from before Privacy 1.8 says yes here even with the permission on file; useApprove keeps it.
    if ((!send.view?.granted || (send.view as { ask?: true }).ask) && !permit) return setPermit(true);
    const ok = await approve.go(
      {
        key: draftKey(`w2:${key}`, who.email, subject, full),
        to: who.email!,
        toName: who.name,
        subject,
        body: full,
        kind: "intro",
        company: co?.id ?? null,
        effect: asking ? { type: "pipeline.sent", companyId: co!.id, from: "network", channel: help ? "intro" : undefined, to: { name: who.google ? null : who.name }, ...(help ? { intro: true } : {}), week: true } as never : null,
      },
      () => {
        if (asking) void trySave(toast, () => keepWay(co!.id, way!.route, true)).then(staleW2);
        finish({ tab: "Sent from your Gmail", title: `Your email to ${f} is on its way.`, line: null });
      },
    );
    if (!ok) setPermit(false);
  };
  const invited = (how: "gmail" | "copy") => job.kind === "invite" && void trySave(toast, () => sendInvite({ name: who.name, ...(who.email ? { email: who.email } : {}), how }));
  const copy = async () => {
    const ok = await copyText(!onMerlin && who.email && subject ? `${subject}\n\n${full}` : full);
    if (!ok) return toast("That didn't copy. Select the note and copy it yourself.", true);
    invited("copy");
    sentSelf.ask("Copied");
  };

  if (done)
    return (
      <Sheet key="done" tab={done.tab} title={done.title} onClose={onClose}>
        {done.line ? <p className="m-sub">{done.line}</p> : null}
        <button type="button" className="m-btn m-btn-primary w2-wide" onClick={onClose}>
          Back to Warm Paths
        </button>
      </Sheet>
    );
  if (sentSelf.open)
    return (
      <Sheet key="asked" tab={sentSelf.said || "Opened in your email"} title={sentHead(f)} onClose={sentSelf.close}>
        <div className="w2-sheet-b">
          <button type="button" className="m-btn m-btn-primary" data-sent-yes onClick={sentSelf.yes}>
            {SENT_YES}
          </button>
          <button type="button" className="m-btn m-btn-secondary" data-sent-notyet onClick={sentSelf.notYet}>
            {SENT_NOT_YET}
          </button>
        </div>
      </Sheet>
    );
  if (permit)
    return (
      <Sheet key="permit" tab="One time only" title="Let Merlin send from your Gmail?" onClose={onClose}>
        <p className="m-sub">Merlin sends only the emails you tap Send on. Google asks you once.</p>
        {approve.err ? <p className="w2-err" role="alert">{approve.err}</p> : null}
        <div className="w2-sheet-b">
          <button type="button" className="m-btn m-btn-primary" disabled={approve.busy} onClick={() => void goMail()}>
            Allow and send
          </button>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => (setSelfSend(true), setPermit(false))}>
            I&apos;ll send it myself
          </button>
        </div>
      </Sheet>
    );

  const title =
    job.kind === "ask" || (job.kind === "note" && help)
      ? `${way?.decides ? "Message" : "Ask"} ${f} about ${co ? coSay(co) : "an intro"}.`
      : job.kind === "connect"
        ? who.rel === "new"
          ? `Tell ${f} why you're reaching out.`
          : `Connect with ${f}.`
        : job.kind === "catchup" || job.kind === "peer"
          ? job.joined
            ? `Congratulate ${f}.`
            : who.met
              ? `Catch up with ${f}.`
              : `Say hello to ${f}.`
          : job.kind === "invite"
            ? `Invite ${f} to Merlin.`
            : job.kind === "offer"
              ? `Offer ${f} an introduction.`
              : `${onMerlin ? "Message" : "Write to"} ${f}.`;
  const g = who.email && !onMerlin ? gmailLink(who.email, subject, full) : null;
  const ask = () => (invited("gmail"), sentSelf.ask());
  return (
    <Sheet key="note" tab={job.kind === "connect" ? "Connect on Merlin" : onMerlin ? "Message on Merlin" : mail ? "From your Gmail" : g ? "From your own email" : "Copy and send"} title={title} onClose={onClose}>
      {!onMerlin && who.email ? <p className="m-small">{`To ${who.name}, ${who.email}`}</p> : null}
      {!onMerlin && !who.email && !held ? <p className="m-small" data-w2-noemail>{noEmailWords(f)}</p> : null}
      {!onMerlin && !who.email && held ? <NoEmail first={f} look="ui3" personId={held} locked /> : null}
      {!onMerlin && who.email ? <SubjectBox className="wp-subj" value={subject} onChange={setSubject} label="Subject" /> : null}
      <textarea value={body} maxLength={2000} aria-label={onMerlin ? `Your message to ${f}` : `Your note to ${f}`} onChange={(e) => setBody(e.target.value)} />
      {link ? <p className="m-small w2-link">{link}</p> : null}
      {err || approve.err ? <p className="w2-err" role="alert">{err ?? approve.err}</p> : null}
      <div className="w2-sheet-b">
        {onMerlin ? (
          <button type="button" className="m-btn m-btn-primary" disabled={busy} aria-busy={busy} data-w2-send="merlin" onClick={() => void say()}>
            {busy ? "Sending" : job.kind === "connect" ? "Send request" : "Send message"}
          </button>
        ) : mail ? (
          <button type="button" className="m-btn m-btn-primary" disabled={approve.busy} aria-busy={approve.busy} data-w2-send="gmail" onClick={() => void goMail()}>
            {approve.busy ? "Sending" : "Send email"}
          </button>
        ) : (
          <>
            {g ? (
              <a className="m-btn m-btn-primary" href={g} target="_blank" rel="noreferrer" data-w2-send="open" onClick={ask}>
                <BrandLogo brand="gmail" size={18} named />
                Open in Gmail
              </a>
            ) : null}
            <button type="button" className={`m-btn ${g ? "m-btn-secondary" : "m-btn-primary"}`} data-w2-send="copy" onClick={() => void copy()}>
              <Ic n="copy" />
              Copy message
            </button>
            {g ? (
              <a className="m-btn m-btn-secondary" href={mailtoLink(who.email, subject, full)} data-w2-send="mailto" onClick={ask}>
                Other email app
              </a>
            ) : null}
          </>
        )}
      </div>
      <HowThis>
        {onMerlin
          ? `${f} reads your note in Messages on Merlin and can answer there. Only the two of you see it.`
          : mail
            ? "The email goes from your own Gmail address, and only when you tap Send. You have 30 seconds to undo it."
            : `Merlin sends nothing here. You send the note yourself, then say it went, so Merlin keeps track of who you asked.`}
      </HowThis>
    </Sheet>
  );
}
