"use client";

/**
 * What the company page's people share (app/post/ui3/company/People.tsx draws the one list): a person row's card (refOf),
 * a fractional's card and their one action (HolderBtn, HolderAct), how to reach them by email (HolderReach), Connect your
 * network, and the note to whoever decides with nobody named yet (CompanyNoteSheet).
 *
 * Nothing goes out without the member's tap: Message on Merlin and Invite to connect open the note first, and every spend
 * is the record's own unlock (it quotes and asks first).
 */
import { openSeatView } from "../seatsPage/seatEdit";
import { ConnectInvite } from "../ConnectInvite";
import { HowThis } from "../HowThis";
import { IntroAsk } from "../IntroAsk";
import { chosenVoice } from "@/lib/voice";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { buyerCtx } from "@/lib/moves";
import { clientKinds, myWords } from "@/lib/partners";
import { draftNote, gmailLink, introTie, noteFacts, sawClause, type NoteFacts } from "@/lib/moveNote";
import { peerAct } from "@/lib/paths/ties";
import { companyStory, peerTieOf } from "@/lib/outreachStory";
import { useApp } from "../shell/pages";
import { ContactUnlock, Plus, useUi } from "../ui";
import { sameAct, useKnown } from "../network/usePaths";
import { shown, type CoInfo } from "../model";
import type { PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView, KnownView, SameAsk } from "@/lib/paths/types";
import { clayValueOf, useClay } from "../clayClient";
import { ClayAdd, ClayButton, ClayValue, ENRICH_EMAIL, useClayFind } from "../clay/Clay";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";
import { noEmailWords } from "../NoEmail";
import { emailOnFile } from "../company/sections/env";
import { Art } from "./illustrations";
import { BallArt } from "../ball";
import { Ic } from "./icons";
import { Av, Chip } from "./parts";
import { coName } from "./model";
import { AddToMerlin, DraftBtn, DraftSheet, GiveChips, PcAbout, PcHead, PersonBtn, PersonContacts, PopCard, cardCo, type PersonRef } from "./PersonCard";
import { clayNeverOf, earnAmt, earnMark, earnOf, personGives, tenureLine, whyTheyMatter, type WhyIn } from "./personModel";
import { ImportPicker } from "./ImportPicker";
import { useAddThem } from "./AddConfirm";
import { coPeople, hireFnOf, hiringManager, leadersFirst, linkedInPeople, nameKey, openRolesApart, openRolesN, openRolesOf, pathsIn, reportLine, seatCountWords, seatWays, seatWayDates, seatsOf, profileSearch, seatDates, webLink, type CoPerson, type NoPathSteps, type PathPerson, type ReportLine, type SeatLine, type SeatWay, peerLine } from "./coIntel";

const first = (n: string) => n.trim().split(/\s+/)[0] || n;

/** A person row's card: the record, else the member's own contact. */
export const refOf = (i: CoInfo, x: CoPerson): PersonRef => ({
  companyId: i.c.id,
  recordId: x.p?.id ?? null,
  knownKey: x.k?.key ?? null,
  label: x.name ?? `${x.rel ?? (x.leader ? "A leader" : "Someone")} at ${coName(i)}`,
  named: !!x.name,
  sub: x.title,
});

/**
 * Nobody the member knows is on file there: the one way to fix it, connecting their contacts through the flows Merlin
 * already has (Google, the LinkedIn connections file, a contacts file, or their own Claude or ChatGPT on Agent access).
 */
export function ConnectContacts({ className = "m-btn m-btn-secondary m-btn-sm" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} data-connect-contacts onClick={() => setOpen(true)}>
        <Ic n="plus" />
        Connect your network
      </button>
      {open && <ImportPicker assistant title="Connect your network" lede="Merlin shows how to use your network to get connected to companies." backLabel="Back to the company" onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The member's own contact for a fractional who held a seat there ("You know this person", from their Google contacts or
 * their own files): matched by the seat, else by their full name at this company. The member's own, never another's.
 */
export function useHolderKnown(i: CoInfo, s: Pick<SeatLine, "id" | "name">): KnownPersonView | null {
  const known = useKnown().known;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => knownHolder(known, i, s), [known, i, s.id, s.name]);
}
function knownHolder(known: KnownView | null | undefined, i: CoInfo, s: Pick<SeatLine, "id" | "name">): KnownPersonView | null {
  if (!known || !s.name || i.c.hidden) return null;
  const all = [...(known.holders ?? []), ...known.people].filter((x) => !x.away);
  const nk = nameKey(s.name);
  return all.find((x) => x.seats?.includes(s.id)) ?? all.find((x) => !!nk && nameKey(x.name) === nk && (x.company === i.c.id || !!x.seats?.length)) ?? null;
}

/** The same for a note opened with no seat worked out yet. */
export function useSeatKnown(i: CoInfo | null, s: Pick<SeatLine, "id" | "name"> | null): KnownPersonView | null {
  const known = useKnown().known;
  return useMemo(() => (i && s ? knownHolder(known, i, s) : null), [known, i, s]);
}

/** "Is this your contact?" (lib/paths/same.ts): the question waiting for this seat's fractional, or null. */
function useSameAsk(i: CoInfo, s: Pick<SeatLine, "id" | "name">): SameAsk | null {
  const known = useKnown().known;
  if (!s.name || i.c.hidden) return null;
  return known?.asks?.find((a) => a.seats.includes(s.id)) ?? null;
}

/**
 * One of the member's own contacts has this fractional's exact name and nothing says more: asked once, in place of "No email
 * yet". Two or more with the name: which one. Only the member sees it, and the answer stays theirs.
 */
export function SameCard({ ask, seat, who, title, onSaid }: { ask: SameAsk; seat: string; who: string; /** The question by itself on the page, so it names who it asks about. */ title?: string; /** The answer is kept: read the page again. */ onSaid?: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const one = ask.options.length === 1 ? ask.options[0] : null;
  const say = async (pick: string | null) => {
    if (busy) return;
    setBusy(true);
    const r = await sameAct(seat, pick);
    setBusy(false);
    if (!r.error) onSaid?.();
    toast(r.error ?? r.message ?? "Saved.", !!r.error, r.error ? undefined : { action: { label: "Undo", onClick: () => void sameAct(seat, null, true).then((u) => toast(u.error ?? u.message ?? "Taken back.", !!u.error)) } });
  };
  return (
    <div className="pc-st pc-same" data-state="ask" data-same-ask={ask.options.length}>
      <span className="pc-st-h">
        <b>{one ? title ?? "Is this your contact?" : `Which one is ${who}?`}</b>
      </span>
      {one ? (
        <>
          <span className="pc-same-o">
            <span className="pc-v">{one.email ?? ask.name}</span>
            <small>{one.line}</small>
          </span>
          <span className="pc-st-a">
            <button type="button" className="m-btn m-btn-primary m-btn-sm" disabled={busy} onClick={() => void say(one.token)} data-same="yes">
              Yes, that&apos;s them
            </button>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void say(null)} data-same="no">
              No
            </button>
          </span>
        </>
      ) : (
        <span className="pc-same-l">
          {ask.options.map((o) => (
            <button key={o.token} type="button" className="pc-same-b" disabled={busy} onClick={() => void say(o.token)} data-same="pick">
              <span className="pc-v">{o.email ?? ask.name}</span>
              <small>{o.line}</small>
            </button>
          ))}
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void say(null)} data-same="no">
            None of them
          </button>
        </span>
      )}
    </div>
  );
}

/**
 * The question on the company's People card itself, one at a time: until it is answered the page has no way in through them,
 * so it is never left for a tap on their name (owner audit, Dec 23, 2026). Nothing where nobody waits for an answer.
 */
export function SeatAsk({ i, seats }: { i: CoInfo; seats: readonly SeatLine[] }) {
  const known = useKnown().known;
  if (i.c.hidden || !known?.asks?.length) return null;
  for (const s of seats) {
    const ask = s.name ? known.asks.find((a) => a.seats.includes(s.id)) : undefined;
    if (!ask || !s.name || knownHolder(known, i, s)?.email) continue;
    const met = ask.options.length === 1 && /\bYou met\b/.test(ask.options[0].line);
    return <SameCard key={s.id} ask={ask} seat={s.id} who={first(s.name)} title={met ? `Is this the ${s.name} you met?` : `Is ${s.name} your contact?`} />;
  }
  return null;
}

/** Their record on Merlin by name, at the seat or the company: where Add it to Merlin and Add their email put it. */
const holderRec = (i: CoInfo, s: SeatLine): PersonRec | null => {
  if (!s.name) return null;
  const k = nameKey(s.name);
  return [...s.e.people, ...i.c.people].find((p) => p.cells.name?.s === "value" && nameKey(p.cells.name.v) === k) ?? null;
};

/**
 * How to reach a fellow fractional who held a seat there, by email: their email on file (nothing here); else the one in
 * the member's own contacts ("In your Google contacts", with Use it and Add it to Merlin for a credit, only on that tap);
 * else the find-email button (Clay connected or not; switched off, with why, for someone never sent to Clay) and Add
 * their email where Merlin holds their record. A member on Merlin is reached on Merlin. `compact`: a list row's line.
 */
export function HolderReach({ i, s, compact = false, gmail = null }: { i: CoInfo; s: SeatLine; compact?: boolean; gmail?: string | null }) {
  const c = useApp();
  const ui = useUi();
  const k = useHolderKnown(i, s);
  const f = useClayFind("s", s.id, "email", s.name ? first(s.name) : undefined);
  if (!s.name || i.c.hidden) return null;
  const firstName = first(s.name);
  const rec = holderRec(i, s);
  if (emailOnFile([...s.e.people, ...i.c.people], s.name)) return null;
  const mine = k?.email ?? null;
  const fact = rec ? { entity: "contact" as const, id: rec.id, field: "email" } : null;
  const canAdd = !!fact && rec?.cells.email?.s === "empty";
  const earn = canAdd ? earnOf(c.me, { entity: "contact", field: "email", companyId: i.c.id, own: cardCo(i).own }) : null;
  if (mine)
    return (
      <div className="gk" data-holder-known data-state="have">
        <span className="gk-h">
          <span className="gk-l">{k?.src.includes("google") ? "In your Google contacts" : "In your own contacts"}</span>
          <span className="gk-v">{mine}</span>
        </span>
        {!compact && <small className="gk-n">{canAdd ? "Only you see this email. Merlin has it only if you add it." : "Only you see this email."}</small>}
        <span className="gk-a">
          {/* In the seat now: "Catch up with Robin" under this opens the same note, with this address. One button for it. */}
          {!peerLine(s) && <a className="m-btn m-btn-secondary m-btn-sm" href={gmail ?? `mailto:${mine}`} {...(gmail ? { target: "_blank", rel: "noopener noreferrer" } : {})} data-use-it title={gmail ? "Opens Gmail with their email and your note. Nothing is sent until you send it." : "Opens your mail app with their email. Nothing is sent until you send it."}>
            <Ic n="mail" />
            {/* Name the move (button audit #33): "Email Melissa", never a bare "Use it". */}
            Email {firstName || "them"}
          </a>}
          {canAdd && fact && <AddToMerlin fact={fact} value={mine} earn={earn} first={firstName} field="email" />}
        </span>
      </div>
    );
  if (s.member) return null;
  // Their email is on Merlin, locked: the record's own unlock, never a search for what Merlin has.
  if (rec?.cells.email?.s === "locked")
    return (
      <span className="gk-a" data-holder-unlock>
        <ContactUnlock id={rec.id} field="email" who={firstName} named cell={rec.cells.email} />
      </span>
    );
  return (
    <div className="gk" data-holder-find>
      {f.value ? (
        <ClayValue value={f.value} label="Email" add={canAdd && fact ? <ClayAdd fact={{ entity: "contact", id: fact.id, field: "email" }} value={f.value} at={{ companyId: i.c.id, own: cardCo(i).own }} who={firstName} /> : null} />
      ) : (
        <span className="gk-a">
          <ClayButton f={f} kind="s" id={s.id} field="email" who={firstName} never={clayNeverOf(cardCo(i))} label={ENRICH_EMAIL} />
          {canAdd && fact && (
            <button type="button" className="add" data-add-email {...earnMark(earnAmt(earn, "email", ui.me), "Add their email")} onClick={(e) => ui.edit(e.currentTarget, fact)}>
              + Add their email
              <Plus n={earnAmt(earn, "email", ui.me)?.credits} />
            </button>
          )}
        </span>
      )}
      {f.line}
    </div>
  );
}

/** A seat holder's name or avatar as a button that opens their person view. */
export function HolderBtn({ i, w, onRecord, className = "", children }: { i: CoInfo; w: SeatWay; onRecord: () => void; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" className={`pc-btn ${className}`} aria-haspopup="dialog" aria-expanded={open} onClick={(e) => (e.stopPropagation(), setOpen((x) => !x))}>
        {children}
      </button>
      {open && ref.current && <HolderCard at={ref.current} i={i} w={w} onRecord={onRecord} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * A fellow fractional who held a seat there, as a person view: who they are (the seat's role), how long (the seat's
 * dates), why they matter (they know who decides and how the company buys), and how to reach them: on Merlin (Message
 * on Merlin), their email when the member has it (Open in Gmail with the note), else "No email on file" with the one
 * way there is (Invite to connect with the seat's claim link, their public profile, or opening who held it).
 */
function HolderCard({ at, i, w, onRecord, onClose }: { at: HTMLElement; i: CoInfo; w: SeatWay; onRecord: () => void; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const s = w.s;
  const name = s.name;
  const firstName = name ? first(name) : null;
  const known = useHolderKnown(i, s);
  const ask = useSameAsk(i, s);
  const { mine } = useClay();
  const onFile = name && !i.c.hidden ? emailOnFile([...s.e.people, ...i.c.people], name) : null;
  // Their email on file, else the member's own (their Google contacts or files), else what the member's Clay found.
  const ownEmail = !onFile && name && !i.c.hidden ? (known?.email ?? clayValueOf(mine, "s", s.id, "email")) : null;
  const email = onFile ?? ownEmail;
  const lockedRec = !!name && !i.c.hidden && holderRec(i, s)?.cells.email?.s === "locked";
  const note = useMemo(() => (name && !i.c.hidden ? holderDraft(i, s, s.member || !s.invite ? "merlin" : "invite", known, ownEmail) : null), [i, s, name, known, ownEmail]);
  const facts = useMemo(() => (note ? noteFacts(note.m, note.row, c.me, typeof window === "undefined" ? "" : window.location.origin) : null), [note, c.me]);
  const text = useMemo(() => (facts ? draftNote(facts, c.me.voice ?? null) : null), [facts, c.me.voice]);
  const gmail = email && text ? gmailLink(email, text.subject, text.body) : null;
  const label = name ?? (s.active ? `Their current ${s.what}` : `Their former ${s.what}`);
  const why = whyTheyMatter({ seat: { what: s.what, active: s.active, undated: s.undated, member: s.member } });
  return (
    <PopCard at={at} label={label} onClose={onClose} dep={label}>
      <PcHead name={label} named={!!name} title={s.role || s.fn ? s.what : "A fractional seat"} co={cardCo(i)} onClose={onClose} pic={name ? s.e.holderPic : null} />
      <div className="pc-chips">
        <span className="m-chip sm cobalt">Fellow fractional</span>
        <span className="m-chip sm">{s.active ? "Current seat" : "Past seat"}</span>
      </div>
      <PcAbout role={`${s.what} at ${cardCo(i).words}`} tenure={tenureLine(s.start, s.active ? null : s.end)} why={why} />
      <div className="pc-sec pc-contact" data-pc="contact">
        <p className="m-eyebrow muted">How to reach them</p>
        {s.member ? (
          <div className="pc-st" data-state="have" data-field="merlin">
            <span className="pc-st-h">
              <span className="pc-st-l">Merlin</span>
              <b>On Merlin: message them</b>
            </span>
            <small>{firstName ?? "They"} {s.active ? "is" : "was"} their fractional and is a member. Your message goes to their Merlin inbox when you send it.</small>
          </div>
        ) : null}
        {ask && !onFile && !known?.email ? (
          <SameCard ask={ask} seat={s.id} who={firstName ?? "them"} />
        ) : ownEmail || (!email && name && !i.c.hidden && !s.member) ? (
          <div className="pc-st" data-state={ownEmail ? "have" : "missing"} data-field="email">
            <span className="pc-st-h">
              <span className="pc-st-l">Email</span>
              <b>{ownEmail ? "You have their email" : lockedRec ? "Merlin has their email" : "No email yet"}</b>
            </span>
            {!ownEmail && !lockedRec && <small>{`${noEmailWords(firstName)} ${s.invite ? "Find it, add it if you know it, or invite them." : "Find it, or add it if you know it."}`}</small>}
            <HolderReach i={i} s={s} gmail={gmail} />
          </div>
        ) : email ? (
          <div className="pc-st" data-state="have" data-field="email">
            <span className="pc-st-h">
              <span className="pc-st-l">Email</span>
              <b>You have their email</b>
            </span>
            <span className="pc-st-v">
              <span className="pc-v">{email}</span>
            </span>
          </div>
        ) : (
          <div className="pc-st" data-state={w.act === "see" || w.act === "company" ? "unlock" : "missing"} data-field="email">
            <span className="pc-st-h">
              <span className="pc-st-l">Email</span>
              {/* A locked company: one line with the lock, never "Merlin has their email" beside it (owner 2026-12-08). */}
              {w.act === "company" ? (
                <b className="pc-st-note" data-opens-with>
                  <Ic n="lock" />
                  Opens with the company
                </b>
              ) : (
                <b>{w.act === "see" ? "Merlin has their email" : "No email yet"}</b>
              )}
            </span>
            {w.act !== "company" && (
              <small>
                {w.act === "see"
                  ? "Who held this seat is on Merlin. 1 credit opens who it is and their role. Merlin asks before it spends."
                  : `${noEmailWords(firstName)} ${s.member ? "Message them on Merlin instead." : s.invite ? "Invite them: the note carries their seat's claim link, and you send it yourself." : "Find them on LinkedIn to reach them."}`}
              </small>
            )}
          </div>
        )}
        <span className="pc-st-a">
          <HolderAct i={i} w={w} onRecord={() => (onClose(), onRecord())} />
          {gmail && !ownEmail && !peerLine(s) && (
            <a className="m-btn m-btn-secondary m-btn-sm" href={gmail} target="_blank" rel="noopener noreferrer" data-gmail>
              <Ic n="mail" />
              Open in Gmail
            </a>
          )}
          {text && (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => void copyText(`${text.subject}\n\n${text.body}`).then((ok) => toast(ok ? "Note copied. Paste it where you reach them." : "That didn't copy. Select the note and copy it yourself.", !ok))}>
              <Ic n="copy" />
              Copy note
            </button>
          )}
        </span>
      </div>
      <p className="m-small pc-note">{i.c.hidden ? "This company is locked: who held its seats opens with it. Nothing is spent until you say yes." : "Merlin never sends anything for you."}</p>
    </PopCard>
  );
}

/** A seat holder as a Move, for the note (Message on Merlin, Invite to connect): only a name the record shows. */
export function holderDraft(i: CoInfo, s: SeatLine, act: "merlin" | "invite", known: KnownPersonView | null = null, own: string | null = null): { m: Move; row: RadarRow } {
  const base = { id: i.c.id, name: i.c.name, hidden: false, facts: "", hiring: false, open: null, band: null, why: "", title: "", line: "" };
  const file = s.name ? emailOnFile([...s.e.people, ...i.c.people], s.name) : null;
  // Their address on file, else the member's own for them; and how well they know them, from their own contacts alone.
  const mine = file ? null : known?.email ?? own;
  const tie = peerTieOf(known);
  const email = file ?? mine;
  // Someone in the seat now: the catch-up note, on Merlin when they are a member, else from the member's own mail.
  const invite = act === "invite" && !peerLine(s);
  return {
    m: { ...base, way: { kind: "holder", seatId: s.id, fn: s.fn, role: s.role, name: s.name, member: s.member, invite: s.invite, email, ...(s.active ? { now: true } : s.undated ? { undated: true as const } : {}), tie, ...(mine ? { own: true as const } : {}) }, do: invite ? "holderInvite" : "holderMessage" },
    row: { id: i.c.id, kinds: [], lines: [] },
  };
}

/** The one action for a fractional who held a seat there. */
export function HolderAct({ i, w, onRecord, quiet = false }: { i: CoInfo; w: Pick<SeatWay, "s" | "act">; onRecord: () => void; /** A list row: never the lime button. */ quiet?: boolean }) {
  const c = useApp();
  const ui = useUi();
  const [draft, setDraft] = useState<{ m: Move; row: RadarRow } | null>(null);
  const s = w.s;
  const name = s.name;
  const known = useHolderKnown(i, s);
  // One lime button on the card: the question above, while it waits.
  const asking = !!useSameAsk(i, s);
  // A locked company's seat holder opens with the company, by the head's one Unlock button: no button of its own (owner 2026-12-14).
  if (w.act === "company") return null;
  if (w.act === "see")
    return (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" title="Merlin quotes the price and asks before it spends." onClick={() => void ui.unlock({ entity: "engagement", id: s.id, field: "operator" })}>
        <Ic n="lock" />
        See who held it
      </button>
    );
  if (!name) return null;
  // In a seat there now, or one with no dates: a peer to catch up with, whoever they are to the member (lib/paths/ties.ts). Never an ask for an introduction.
  if (peerLine(s))
    return (
      <>
        <button type="button" className={`m-btn m-btn-sm ${quiet || asking ? "m-btn-secondary" : "m-btn-primary"}`} onClick={() => setDraft(holderDraft(i, s, "merlin", known))} title={`A note to ${first(name)} in your voice. Nothing goes out until you send it.`} data-catch-up>
          {peerAct(first(name), peerTieOf(known) !== "never")}
        </button>
        {!quiet && s.invite && !s.member && <ConnectInvite p={{ who: `s:${s.id}`, name, fn: s.fn ?? null, path: s.invite.path, at: s.invite.at, n: s.invite.n, connected: s.invite.connected }} me={ui.me.name} />}
        {draft && <DraftSheet draft={draft} to={{ name, role: s.what }} hideWarmth onClose={() => setDraft(null)} onAgent={() => (setDraft(null), c.openPage("agent"))} />}
      </>
    );
  // Not on Merlin: find them on LinkedIn, with the ask for an introduction drafted (fresh-eyes new-cmo-warm-intro-2).
  if (w.act === "profile") return <IntroAsk ui3 name={name} fn={s.fn} now={s.active} company={i.c.hidden ? null : i.c.name} me={ui.me} known={known} />;
  // Not on Merlin: Invite (app/post/ConnectInvite.tsx), found by the seat: "Invite sent" once sent, "Connected" once they join.
  if (s.invite && !s.member) return <ConnectInvite p={{ who: `s:${s.id}`, name, fn: s.fn ?? null, path: s.invite.path, at: s.invite.at, n: s.invite.n, connected: s.invite.connected }} me={ui.me.name} />;
  return (
    <>
      <button type="button" className={`m-btn m-btn-sm ${w.act === "merlin" && !quiet ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => setDraft(holderDraft(i, s, w.act as "merlin" | "invite", known))} title={w.act === "merlin" ? `${first(name)} is on Merlin. You see the note before it goes.` : `${first(name)} isn't on Merlin yet. The note carries their seat's claim link, and you send it yourself.`}>
        <Ic n={w.act === "merlin" ? "chat" : "plus"} />
        {w.act === "merlin" ? (quiet ? `Message ${first(name)}` : "Message on Merlin") : s.invite?.at ? "Invite again" : "Invite"}
      </button>
      {draft && <DraftSheet draft={draft} to={{ name, role: s.what }} hideWarmth onClose={() => setDraft(null)} onAgent={() => (setDraft(null), c.openPage("agent"))} />}
    </>
  );
}

/** The drafted note to whoever decides at a company, with nobody named yet (the company page's Draft a note). */
export function CompanyNoteSheet({ i, radar, by, onClose }: { i: CoInfo; radar: RadarRow | null; /** Who introduced the member there: the note opens with it. */ by?: string | null; onClose: () => void }) {
  const c = useApp();
  const row: RadarRow = radar ?? { id: i.c.id, kinds: [], lines: [] };
  // An open role there with nobody named: the To line names the hiring manager by that role.
  const fn = c.me.function && c.me.function !== "Other" && c.me.function !== "Executive" ? c.me.function : null;
  const role = companyStory(i.c, row, fn).triggers.find((t) => t.kind === "role");
  const open: Move["open"] = role ? { kind: "role", seatId: role.field.replace(/^seat:/, ""), title: role.title ?? `Fractional ${fn ?? "role"}`, fn: role.fn ?? null, since: null, posting: null } : null;
  const m: Move = { id: i.c.id, name: i.c.name, hidden: false, facts: "", hiring: !!open, open, band: null, why: "", title: "", line: "", way: { kind: "none" as const }, do: "buyer" as const } as Move;
  return <DraftSheet draft={{ m, row }} facts={directFacts(i, c.me, row, by)} to={null} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
}

/** The note to whoever decides, when nobody there is named yet: the company's free facts, no name, nothing sent. */
function directFacts(i: CoInfo, me: ReturnType<typeof useApp>["me"], row: RadarRow, by?: string | null): NoteFacts {
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  return {
    kind: "buyer",
    company: i.c.name,
    to: null,
    since: null,
    saw: sawClause(row, i.c.name),
    me: { first: first(me.name), name: me.name, as: myWords(me.title, me.function), fn, clients: clientKinds(me.icp) },
    seat: null,
    role: null,
    link: null,
    pattern: buyerCtx(i.c, me, null),
    // The outreach engine (lib/outreachStory.ts): the company's own record and the member's proof, or the gate.
    story: { company: companyStory(i.c, row, fn, Date.now(), { proof: me.proof ?? null }), proof: me.proof ?? null, tie: by ? introTie(by) : null },
  };
}

