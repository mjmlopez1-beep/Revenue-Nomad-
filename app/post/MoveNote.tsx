"use client";

/**
 * The drafted note: a move's Draft button opens it. A short note the member can edit, written from
 * a template for the situation (someone they know, asking for an intro, the seat holder, an invite
 * to connect, an open role), in their own voice when they saved one (lib/moves.ts draftNote,
 * lib/voice.ts). No service writes it: the words are templates, filled with facts already on the
 * member's own screen and nothing else. Never a locked fact, a rate or anything of another member's.
 *
 * Merlin drafts, the member sends: Copy, Open in Gmail (a compose link with the subject and the
 * note, and the address only when the member already has it: their own contacts, or a contact they
 * unlocked) or another mail app, and Message on Merlin for a seat holder who is a member. With no
 * address on file: Find them on LinkedIn (the note copied, a search in a new tab) and Add their
 * email for a credit (app/post/NoEmail.tsx). Nothing here sends on its own. What they edit stays in this sheet. "Mark as sent", or using the note,
 * puts the company in the member's pipeline at Sent (lib/pipeline.ts) and the move leaves today's.
 *
 * With Approve and send on (lib/send, RN_SEND): To is a field (the address on file, or one they
 * type), and "Approve and send" sends the note from the member's own Gmail after 30 seconds to
 * undo. Once it went, the server does what Mark as sent does (`sendAs.effect`), and the page's
 * own follow-on runs (`sendAs.onGmailSent`). Off: the sheet is exactly as before.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Me } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import { buyerWhat, knowLine, type Move } from "@/lib/moves";
import { draftNote, gmailLink, mailtoLink, noteFacts, type NoteFacts } from "@/lib/moveNote";
import { hiringManager, type FixKey, type Gate } from "@/lib/outreachStory";
import { firstOf } from "@/lib/partners";
import { webLink } from "@/lib/links";
import { IconExternal, useToast } from "../ui/shared";
import { copyText } from "./hooks";
import { Sheet, useUi } from "./ui";
import { startSeatMessage, openConversation } from "./Messages";
import { VoiceLine } from "./Voice";
import { IntroBlock } from "./network/IntroWhy";
import { STRENGTH_WORDS, type Warmth } from "@/lib/google/types";
import { WarmthChip, type Strength } from "../ui/system";
import type { IntroPlanView } from "@/lib/paths/intro";
import { moveSent } from "@/lib/moves";
import type { SendEffect, SendItemView, SendKind } from "@/lib/send/types";
import { SendIcon, SendPromise, ToInput, draftKey, useApprove } from "./send/Send";
import { useSend, whenSent } from "./send/sendStore";
import { loadPipeline } from "./pipelineStore";
import { clearPersonDraft, flushPersonDraft, keepPersonDraft, usePersonDraft } from "./personDraftStore";
import { RECIPIENT_WORDS, useClayTarget, useRecipientEmail } from "./recipient";
import { NoEmail, lockedEmailWords } from "./NoEmail";
import { noEmailWhy } from "@/lib/warmNote";
import { useKnown } from "./network/usePaths";
import { useAppMaybe } from "./shell/pages";
import { Avatar } from "../ui/Avatar";
import "./movenote.css";

const MAX = 2000;

/**
 * The chip by the person the note is to. From Your network (`strength`: the sheet says how strong the
 * relationship is), the strength words: Strong, Good, Fading or Cold, in the same colours as the warmth.
 */
export function WhoWarmth({ w, strength }: { w: Warmth; strength?: boolean }) {
  return <WarmthChip warmth={strength ? (STRENGTH_WORDS[w] as Strength) : w} />;
}

/**
 * Not enough to make this relevant yet (lib/outreachStory.ts): what is missing, and the one-tap fixes, each a big button
 * that does the thing (Evidence Bank, the company to find who decides, Warm Paths, follow the company). No weak note.
 */
export function GatePanel({ gate, companyId, onDone }: { gate: Gate; companyId: string | null; onDone: () => void }) {
  const ui = useUi();
  const app = useAppMaybe();
  const toast = useToast();
  const go = async (k: FixKey) => {
    if (k === "case") app?.openPage("evidence");
    else if (k === "path") app?.openPage("warm");
    else if ((k === "decider" || k === "unlock") && companyId) ui.openCompany(companyId);
    else if (k === "follow" && companyId) {
      const r = (await ui.act({ type: "follow", companyId, on: true } as never, { quiet: true })) as { ok?: boolean } | undefined;
      toast(r?.ok === false ? "That didn't go through. Try again." : "Following. You'll hear when something changes there.", r?.ok === false);
    }
    onDone();
  };
  return (
    <div className="mn-gate" data-note-gate role="status">
      <p className="mn-gate-h">{gate.title}</p>
      <ul className="mn-gate-miss">
        {gate.missing.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <div className="mn-gate-fixes">
        {gate.fixes.map((f, k) => (
          <button key={f.key} type="button" className={`btn${k === 0 ? " btn-pine" : ""} mn-gate-fix`} data-fix={f.key} onClick={() => void go(f.key)}>
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NoteSheet({
  m, row, me, onClose, onSent, onClaude, facts: given, sentLabel = "Mark as sent", onUsed, intro, sendAs, hideWarmth, personKey = null,
}: {
  m: Move;
  row: RadarRow;
  me: Me;
  onClose: () => void;
  /** Mark as sent, or sent on Merlin ("merlin"). */
  onSent: (channel?: "merlin") => void;
  /** The note was used (Open in Gmail, another mail app, Copy): it goes into the member's pipeline (lib/pipeline.ts). */
  onUsed?: () => void;
  onClaude: () => void;
  /** Your network: the note's facts as that page has them (an "ask" for an introduction), instead of the move's. */
  facts?: NoteFacts | null;
  /** The last button's words (Your network has no move to mark done). */
  sentLabel?: string;
  /** Your network: "Why Jake", and who this person can introduce the member to (lib/paths/intro.ts), or that the note asks generally. */
  intro?: { plan: IntroPlanView | null; first: string; strength: string | null } | null;
  /**
   * Approve and send: what a sent note does on the server (default: the company into the pipeline
   * at Sent, from a record) and what the page does after (default: nothing more).
   */
  sendAs?: { effect?: SendEffect; kind?: SendKind; onGmailSent?: (it: SendItemView) => void };
  /** No relationship band is derived for this person (a contacts file alone): show none rather than a guess. */
  hideWarmth?: boolean;
  /**
   * The one note to this person (lib/personDrafts.ts personDraftKey): what the member changed is kept, and every page that
   * drafts to them opens it as they left it. Null: the note is this sheet's alone.
   */
  personKey?: string | null;
}) {
  const ui = useUi();
  const toast = useToast();
  const facts = useMemo(() => given ?? noteFacts(m, row, me, typeof window === "undefined" ? "" : window.location.origin), [given, m, row, me]);
  const voice = me.voice ?? null;
  const draft = useMemo(() => (facts ? draftNote(facts, voice) : null), [facts, voice]);
  // The angle the member picked (lib/outreachStory.ts: lead with the timing, or with their result).
  const [angle, setAngle] = useState(0);
  const variants = draft?.variants ?? [];
  const claims = useMemo(() => {
    const cites = new Set(variants[angle]?.cites ?? []);
    return (draft?.facts ?? []).filter((x) => cites.has(x.id) || !variants.length);
  }, [draft, variants, angle]);
  const kept = usePersonDraft(personKey);
  const [subject, setSubject] = useState(kept.draft?.subject ?? draft?.subject ?? "");
  const [body, setBody] = useState(kept.draft?.body ?? draft?.body ?? "");
  // The words they typed stay theirs: a voice saved or removed while the sheet is open rewrites the note only when it is still as drafted.
  const drafted = useRef({ subject: draft?.subject ?? "", body: draft?.body ?? "" });
  // Their own version of the note to this person, read after the sheet opened: it takes the place of Merlin's draft while that is untouched.
  const keptSeen = useRef(!!kept.draft || !personKey);
  useEffect(() => {
    if (keptSeen.current || !kept.ready) return;
    keptSeen.current = true;
    if (kept.draft && body === drafted.current.body && subject === drafted.current.subject) {
      setSubject(kept.draft.subject);
      setBody(kept.draft.body);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept.ready, kept.draft]);
  /** A change by the member: kept for this person on every page (as Merlin's draft again, nothing is kept). */
  const change = (s: string, b: string) => {
    setSubject(s);
    setBody(b);
    if (!personKey) return;
    if (s === drafted.current.subject && b === drafted.current.body) void clearPersonDraft(personKey);
    else keepPersonDraft(personKey, s, b);
  };
  useEffect(() => () => (personKey ? flushPersonDraft(personKey) : undefined), [personKey]);
  const ownWords = !!personKey && (subject !== drafted.current.subject || body !== drafted.current.body);
  useEffect(() => {
    if (!draft) return;
    if (body === drafted.current.body) setBody(draft.body);
    if (subject === drafted.current.subject) setSubject(draft.subject);
    drafted.current = { subject: draft.subject, body: draft.body };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  const [used, setUsed] = useState(false);
  const send = useSend();
  const approve = useApprove();
  // The member's own address for this person when the note doesn't carry one (app/post/recipient.ts, the one lookup every note
  // uses): their connections file or Google contacts, an email they added or unlocked, or one their Clay found (it lands here
  // as soon as Clay answers). "No email on file" only when none of these has one.
  // Enrich with Clay for them: the person on the record, or someone from the member's own contacts ("from your contacts"),
  // who has no record on Merlin. The server refuses California, outside the US and opted out; nothing goes until a tap.
  const clayAt = useClayTarget({
    companyId: m.id,
    name: m.way.kind === "know" || m.way.kind === "buyer" ? facts?.to?.name ?? null : null,
    personId: m.way.kind === "buyer" && m.way.name ? m.way.personId : null,
  });
  const own = useRecipientEmail({ companyId: m.id, name: facts?.to?.name ?? null, personId: m.way.kind === "buyer" ? m.way.personId : m.way.kind === "know" ? m.way.person.record ?? null : null, clayAt });
  // Someone the member knows: Google connected (the no-email line says it was looked at too), and their record's email on Merlin.
  const googleOn = !!useKnown().known?.sources.google;
  const app = useAppMaybe();
  const knownRec = m.way.kind === "know" && m.way.person.record && !m.hidden ? app?.byId.get(m.id)?.people.find((x) => x.p.id === (m.way.kind === "know" ? m.way.person.record : null))?.p ?? null : null;
  const ownEmail = own?.email ?? null;
  const [toAddr, setToAddr] = useState(facts?.to?.email ?? ownEmail ?? "");
  // An address the member unlocked (or added, or their Clay found) while the note is open becomes its To, unless they typed one of their own.
  const onFile = facts?.to?.email ?? ownEmail ?? "";
  const lastFile = useRef(onFile);
  useEffect(() => {
    if (onFile && onFile !== lastFile.current && (!toAddr.trim() || toAddr === lastFile.current)) setToAddr(onFile);
    lastFile.current = onFile;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onFile]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // The note grows with its text (CSS caps it), so the whole of it shows.
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = box.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [body]);
  if (!facts || !draft) return null;
  // Not enough to make this relevant yet: what is missing and the fixes, never a weak note (the member's own words, kept, still open).
  if (draft.gate && !kept.draft)
    return (
      <Sheet title={facts.to ? `A note to ${firstOf(facts.to.name)}` : "A note"} onClose={onClose} dialog className="mn-sheet" footer={<div className="mn-foot"><button type="button" className="btn mn-done" onClick={onClose}>Close</button></div>}>
        <div className="mn">
          <GatePanel gate={draft.gate} companyId={m.hidden ? null : m.id} onDone={onClose} />
        </div>
      </Sheet>
    );
  const pick = (k: number) => {
    const v = variants[k];
    if (!v) return;
    setAngle(k);
    // Their own edits stay theirs: only a note still as drafted changes angle.
    if (body === drafted.current.body && subject === drafted.current.subject) {
      setSubject(v.subject);
      setBody(v.body);
    }
    drafted.current = { subject: v.subject, body: v.body };
  };

  const to = facts.to;
  const first = to ? firstOf(to.name) : null;
  const way = m.way;
  const holder = way.kind === "holder" ? way : null;
  const onMerlin = facts.kind === "holderMessage" && !!holder;
  const invite = facts.kind === "holderInvite" && holder ? holder : null;
  const linkKept = !invite || !facts.link || body.includes(facts.link);
  // An invite to connect is recorded the first time it goes out, with the note as it reads now: it opens the conversation when they claim the seat.
  const record = () => {
    setUsed(true);
    onUsed?.();
    if (invite) void ui.act({ type: "invite", engagementId: invite.seatId, note: body }, { quiet: true, silentError: true });
  };
  const copy = async () => {
    const ok = await copyText(body);
    toast(ok ? "Note copied. Paste it wherever you reach them." : "That didn't copy. Select the note and copy it yourself.", !ok);
    if (ok) record();
  };
  const sendOnMerlin = async () => {
    if (!holder || busy || !body.trim()) return;
    setBusy(true);
    setErr(null);
    const r = await startSeatMessage(holder.seatId, body.trim());
    setBusy(false);
    if (r.error) return setErr(r.error);
    const c = r.conversation;
    toast(r.message || "Sent.", false, { action: { label: "Open conversation", onClick: () => (c ? openConversation(ui.openPage, c.id) : ui.openPage("messages")) } });
    onSent("merlin");
  };
  const title = (facts.kind === "roleCold" || (facts.kind === "buyer" && !!m.open)) && !to ? "A note for the open role" : `A note to ${first ?? "them"}`;
  // Approve and send: every note but a message to a seat holder on Merlin (that one goes on Merlin).
  const sendable = send.on && !onMerlin;
  const approveIt = () => {
    const addr = toAddr.trim();
    const effect: SendEffect = sendAs?.effect ?? { type: "pipeline.sent", companyId: m.id, from: "record", ...moveSent(m), channel: m.do === "intro" ? "intro" : "email" };
    void approve.go(
      !addr ? "Add their email address to send it." : !subject.trim() ? "Add a subject." : !body.trim() ? "The note is empty." : !linkKept ? `Keep the link in it. It's how ${first} claims the seat.` : {
        key: draftKey(`note:${facts.kind}:${m.id}`, addr, subject, body),
        to: addr,
        toName: to?.name ?? null,
        subject,
        body,
        kind: sendAs?.kind ?? (m.do === "intro" ? "intro" : "move"),
        company: m.id,
        effect,
      },
      (it) => {
        whenSent(it.id, (x) => {
          // An invite to connect is recorded once it went, as with the mail buttons.
          if (invite) void ui.act({ type: "invite", engagementId: invite.seatId, note: body }, { quiet: true, silentError: true });
          if (sendAs?.onGmailSent) sendAs.onGmailSent(x);
          else void loadPipeline(true);
        });
        onClose();
      },
    );
  };
  const buyer = way.kind === "buyer" ? way : null;
  // Open in Gmail: To, the subject and the note as they read now, only with an address on file for them (or one typed into To).
  const mailTo = sendable ? toAddr.trim() : to?.email ?? ownEmail ?? "";
  const gmail = gmailLink(mailTo, subject, body);
  // An open role's note says "I've applied": the posting comes first, then the note.
  const posting = m.do === "reply" && m.open?.posting && m.open.posting !== "locked" ? webLink(m.open.posting) : null;
  const len = [...body].length;
  return (
    <Sheet
      title={title}
      onClose={onClose}
      dialog
      className="mn-sheet"
      footer={
        <div className="mn-foot">
          <div className="mn-acts">
            {posting && (
              <a className="btn btn-pine mn-go" href={posting} target="_blank" rel="noreferrer">
                <IconExternal size={14} /> Open the posting
              </a>
            )}
            {onMerlin && (
              <button type="button" className="btn btn-pine mn-go" disabled={busy || !body.trim() || len > MAX} aria-busy={busy} onClick={() => void sendOnMerlin()}>
                {busy ? "Sending" : "Message on Merlin"}
              </button>
            )}
            {sendable && (
              <button type="button" className={`btn${posting ? "" : " btn-pine"} mn-go sd-approve`} disabled={approve.busy} aria-busy={approve.busy} onClick={approveIt}>
                <SendIcon /> {approve.busy ? "Sending" : "Approve and send"}
              </button>
            )}
            {gmail ? (
              <a className={`btn${onMerlin || posting || sendable ? "" : " btn-pine"} mn-go`} href={gmail} target="_blank" rel="noreferrer" onClick={record}>
                <IconExternal size={14} /> Open in Gmail
              </a>
            ) : (
              // No address on file for them: say so, with the next steps (unlock it; or find them on LinkedIn with the note
              // copied, add their email for a credit, Enrich with Clay), never a bare Gmail. Nothing is sent from here.
              <NoEmail
                look="sheet"
                first={first}
                personId={buyer?.personId ?? knownRec?.id ?? null}
                locked={buyer?.email === "locked" || knownRec?.cells.email?.s === "locked"}
                clay={!!buyer?.name}
                clayAt={m.hidden ? null : clayAt}
                find={to?.name ? { name: to.name, company: m.hidden ? null : m.name, note: body, profile: way.kind === "know" ? way.person.profile ?? null : null } : null}
                onUsed={record}
                addAt={buyer?.name && buyer.email === null && !m.hidden ? m.id : null}
                why={way.kind === "know" ? noEmailWhy(first, way.person.src, googleOn) : null}
                findFree={knownRec?.cells.email?.s === "empty" && !!knownRec.cells.email.find}
                copy={() => void copy()}
              />
            )}
            {gmail ? (
              <button type="button" className="btn mn-go" onClick={() => void copy()}>
                Copy note
              </button>
            ) : null}
            {gmail && (
              <a className="mn-other" href={mailtoLink(mailTo, subject, body)} onClick={record}>
                Another mail app
              </a>
            )}
          </div>
          <div className="mn-last">
          <p className="mn-promise">
            <svg className="mn-shield" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
              <path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <SendPromise
              more
              off={
                <span>
                  <b>Merlin drafts, you send.</b> Merlin never sends for you.
                  <span className="mn-promise-more">
                    {" "}
                    {onMerlin
                      ? "Message on Merlin goes to their Merlin inbox when you press it. The mail buttons open a draft in your own mail."
                      : "This opens as a draft in your own mail, and nothing goes out until you press Send there. Merlin never reads your email."}
                  </span>
                </span>
              }
            />
          </p>
            <button type="button" className={`btn${used ? " btn-pine" : ""} mn-done`} onClick={() => onSent()}>
              {sentLabel}
            </button>
          </div>
        </div>
      }
    >
      <div className="mn">
        <div className="mn-why">
          {to ? (
            <div className="mn-who">
              <Avatar name={to.name} className="mv-av" px={44} label="" />
              <div className="mv-who-t">
                <span className="mn-who-n">{to.name}</span>
                <span className="mv-who-s">
                  {way.kind === "know"
                    ? [[way.person.title, m.name].filter(Boolean).join(", "), knowLine(way.person).replace(/^Last/, "last")].filter(Boolean).join(" · ")
                    : buyer
                    ? [[buyer.title, m.name].filter(Boolean).join(", "), buyerWhat(buyer)].filter(Boolean).join(" · ")
                    : holder
                      ? [holder.role ?? (holder.fn ? `${holder.fn} seat` : "A fractional seat"), m.name, holder.member ? "on Merlin" : "not on Merlin yet"].filter(Boolean).join(" · ")
                      : m.name}
                </span>
              </div>
              {way.kind === "know" && !hideWarmth ? <WhoWarmth w={way.person.warmth} strength={!!intro} /> : null}
            </div>
          ) : null}
          {intro ? (
            facts.kind === "introAsk" || facts.kind === "ask" ? (
              <IntroBlock plan={intro.plan} first={intro.first} strength={intro.strength} />
            ) : (
              <>
                {m.why ? (
                  <p className="mn-now">
                    <b>Why now.</b> {m.why}
                  </p>
                ) : null}
                {intro.plan || intro.strength ? (
                  <p className="mn-now">
                    <b>Why {intro.first}:</b> {intro.plan?.why ?? intro.strength}
                  </p>
                ) : null}
              </>
            )
          ) : m.why ? (
            <p className="mn-now">
              <b>Why now.</b> {m.why}
            </p>
          ) : null}
          {/* What the draft rests on, each with where it is on file (QA audit FUNC-1, lib/outreachStory.ts): nothing else is stated. */}
          {claims.length > 0 && (
            <p className="mn-now" data-note-sources>
              {claims.some((x) => !x.private) && (
                <>
                  <b>What this note rests on.</b> {claims.filter((x) => !x.private).map((x) => `${x.from}: ${x.says}`).join(" · ")}
                </>
              )}
              {/* A fellow member's facts (lib/outreachStory.ts isPrivate): they chose the timing, the note never states them. */}
              {claims.some((x) => x.private) && (
                <span className={claims.some((x) => !x.private) ? "mn-priv" : undefined} data-note-private>
                  <b>Shown to you only. The note never mentions these.</b> {claims.filter((x) => x.private).map((x) => `${x.from}: ${x.says}`).join(" · ")}
                </span>
              )}
            </p>
          )}
          {variants.length > 1 && (
            <div className="mn-angles" role="radiogroup" aria-label="How the note opens" data-note-angles>
              {variants.map((v, k) => (
                <button key={v.angle} type="button" role="radio" aria-checked={angle === k} className={`mn-angle${angle === k ? " on" : ""}`} onClick={() => pick(k)}>
                  {v.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mn-fields">
          {sendable ? (
            <>
              <ToInput id="mn-to" value={toAddr} onChange={setToAddr} name={to?.name ?? null} />
              {to?.email && toAddr.trim().toLowerCase() === to.email.toLowerCase() ? (
                <span className="mn-from">{to.from === "your own contacts" ? "from your own contacts" : "a contact you unlocked"}</span>
              ) : !to?.email && own && toAddr.trim().toLowerCase() === own.email.toLowerCase() ? (
                <span className="mn-from">{RECIPIENT_WORDS[own.from]}</span>
              ) : !to?.email && buyer?.email === "locked" ? (
                <span className="mn-from">{first}&apos;s email is on the record, 1 credit. Or type an address you have.</span>
              ) : null}
            </>
          ) : !onMerlin || to?.email || ownEmail ? (
            <div className="mn-field">
              <span className="mn-k">To</span>
              {to?.email || ownEmail ? (
                <>
                  <span className="mn-v">
                    {to?.name} <span className="mn-addr">{to?.email ?? ownEmail}</span>
                  </span>
                  <span className="mn-from">{to?.email ? (to.from === "your own contacts" ? "from your own contacts" : "a contact you unlocked") : own ? RECIPIENT_WORDS[own.from] : ""}</span>
                </>
              ) : (
                <span className="mn-v mn-v-none">
                  {buyer?.email === "locked"
                    ? `${lockedEmailWords(first)} Or copy the note.`
                    : to
                      ? `No email yet for ${first}.`
                      : facts.kind === "roleCold" || m.open
                        ? `${hiringManager(m.open?.title ?? facts.role)}. Copy the note and send it where the posting says.`
                        : "Nobody named here yet. Copy the note, or find who decides first."}
                </span>
              )}
            </div>
          ) : null}
          <div className="mn-field">
            <label className="mn-k" htmlFor="mn-subject">
              Subject
            </label>
            <input id="mn-subject" className="mn-subject" value={subject} maxLength={160} onChange={(e) => change(e.target.value, body)} />
          </div>
          <label className="sr-only" htmlFor="mn-body">
            Your note
          </label>
          <textarea ref={box} id="mn-body" className="mn-body" value={body} rows={8} maxLength={MAX} onChange={(e) => change(subject, e.target.value)} />
        </div>
        {ownWords && (
          <p className="mn-kept" data-note-kept>
            Your version of this note is kept. It opens the same way wherever you write to {first ?? "them"}.{" "}
            <button type="button" className="mn-kept-reset" onClick={() => change(drafted.current.subject, drafted.current.body)}>
              Use Merlin&apos;s draft again
            </button>
          </p>
        )}
        {!linkKept && (
          <p className="mn-warn" role="alert">
            Keep the link in it. It&apos;s how {first} claims the seat and connects with you.
          </p>
        )}
        {err && (
          <p className="mn-warn" role="alert">
            {err}
          </p>
        )}
        {approve.err && (
          <p className="mn-warn" role="alert">
            {approve.err}
          </p>
        )}
        <VoiceLine me={me} onClaude={onClaude} />
      </div>
    </Sheet>
  );
}
