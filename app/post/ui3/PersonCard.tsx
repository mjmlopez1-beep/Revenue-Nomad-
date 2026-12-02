"use client";

/**
 * One person card for the new design's lists (My Network, Target Companies, Warm Paths, Crystal
 * Ball, the company page): a popover on wider screens, a sheet on phones. It shows what the page
 * already has, by the rules in personModel.ts cardOf: their name and title as the plan allows (the
 * record's own cells), the company (a locked one described, never named), how the member knows
 * them or the path in, their email and phone (shown, or the price to open, or Find with Clay, or
 * Add it for a credit), their LinkedIn when it is open, and the actions: Message (on Merlin for a
 * fellow member; Draft a note, or Open in my Gmail as a draft, for anyone else), Add to pipeline,
 * Open the company. Nothing goes out without the member's tap, and every spend is the record's own
 * unlock (it quotes, asks first and offers Undo).
 *
 * PersonBtn: the avatar or name chip that opens it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import type { PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import type { RadarRow } from "@/lib/radar/types";
import type { Me } from "@/lib/tableTypes";
import type { Move } from "@/lib/moves";
import { buyerCtx, fromGoogle, personNoteMove } from "@/lib/moves";
import { gmailLink, type NoteFacts } from "@/lib/moveNote";
import { normalizeHq } from "@/lib/geo";
import { verifiedWords } from "@/lib/confirmWords";
import { useToast } from "../../ui/shared";
import { useApp } from "../shell/pages";
import { useLayer, useUi } from "../ui";
import { useKnown } from "../network/usePaths";
import { loadPipeline, markAsSent, pipelineAct, usePipeline } from "../pipelineStore";
import { useClay } from "../clayClient";
import { ClayFill } from "../clay/Clay";
import { shown, type CoInfo } from "../model";
import { Ic } from "./icons";
import { Av } from "./parts";
import { coTitle, openRole, relOfWarmth, type RelBand } from "./model";
import { personDraftKey } from "@/lib/personDrafts";
import { EARN_WORDS, cardOf, type Card, type CardCo, type Contact, type Give } from "./personModel";

const NoteSheet = dynamic(() => import("../MoveNote").then((m) => m.NoteSheet), { ssr: false });

/** Who a card is about: whatever the list has, resolved against the record and the member's own contacts. */
export interface PersonRef {
  companyId: string | null;
  /** The person record on Merlin (PersonRec.id). */
  recordId?: string | null;
  /** The member's own key for someone they know (KnownPersonView.key). */
  knownKey?: string | null;
  /** What the list calls them: a name where it shows one, else what they are. */
  label?: string | null;
  /** The label is their name (not "Their CFO"). */
  named?: boolean;
  sub?: string | null;
  /** How the member is connected to them on this page (a path's words). */
  how?: string[];
}

/** The company as the card may show it. */
export function cardCo(i: CoInfo): CardCo {
  const g = normalizeHq(shown(i.c.cells.hq));
  return { id: i.c.id, words: coTitle(i), locked: !!i.c.hidden, own: !!i.c.added || i.engs.some((e) => e.yours), country: g.country, region: g.region };
}

/** The record and the member's own contact a ref points at. */
export function useResolved(r: PersonRef): { i: CoInfo | null; p: PersonRec | null; k: KnownPersonView | null; e: CoInfo["people"][number]["e"] } {
  const c = useApp();
  const known = useKnown().known;
  return useMemo(() => {
    const people = known?.people ?? [];
    let k = r.knownKey ? people.find((x) => x.key === r.knownKey) ?? null : null;
    // Someone on a path by name: the member's own contact of that name (at that company first), wherever they work.
    if (!k && r.named && r.label) k = people.find((x) => x.name === r.label && (!r.companyId || x.company === r.companyId)) ?? (r.companyId ? null : people.find((x) => x.name === r.label) ?? null);
    const coId = r.companyId ?? k?.company ?? null;
    const i = coId ? c.byId.get(coId) ?? null : null;
    const recId = r.recordId ?? k?.record ?? null;
    let hit = i && recId ? i.people.find((x) => x.p.id === recId) ?? null : null;
    if (!hit && i && r.named && r.label) hit = i.people.find((x) => x.p.cells.name?.s === "value" && x.p.cells.name.v === r.label) ?? null;
    if (!k && hit) k = people.find((x) => x.record === hit!.p.id) ?? null;
    return { i, p: hit?.p ?? null, k, e: hit?.e ?? null };
  }, [c.byId, known, r.companyId, r.recordId, r.knownKey, r.named, r.label]);
}

/** The avatar and name (or just the avatar) as a button that opens the person card. */
export function PersonBtn({ r, children, className = "", title, quiet }: { r: PersonRef; children: ReactNode; className?: string; title?: string; /** A second way to the same card (an avatar beside the name's button): out of the tab order. */ quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`pc-btn ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        {...(quiet ? { tabIndex: -1, "aria-hidden": true } : {})}
        title={title ?? `See ${r.named && r.label ? r.label : "this person"}: contact details and what you can do`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((x) => !x);
        }}
      >
        {children}
      </button>
      {open && ref.current && <PersonCard at={ref.current} r={r} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The one drafted note for a person (lib/moves personNoteMove), on every page: the company page, Target Companies,
 * Warm Paths and My Network write the same note to the same person. Someone the member knows ("know", or a first
 * touch when they haven't met), else the person on the record ("buyer"). To is any address the member can see: their
 * own contacts first, else an email they unlocked. The open role in the member's function is the "why now". Null at a
 * locked company.
 */
export function personNote(
  me: Pick<Me, "function">,
  i: CoInfo | null,
  p: PersonRec | null,
  k: KnownPersonView | null,
  rec: { name: string; title: string | null; rel: string | null } | null,
  opts: { intro?: boolean; dm?: boolean; why?: string | null } = {},
): { m: Move; row: RadarRow } | null {
  if (!i || i.c.hidden) return null;
  const em = p?.cells.email;
  const email = k?.email || (em?.s === "value" && em.v ? em.v : em?.s === "locked" ? "locked" : null);
  const r = openRole(i, me.function ?? null);
  const role = r && r.mine ? { seatId: r.e.id, title: r.title } : null;
  return personNoteMove({
    company: { id: i.c.id, name: i.c.name },
    known: k ? { name: k.name, title: k.title, email: k.email, warmth: k.warmth, last: k.last, why: k.why, google: fromGoogle(k.src), dm: !!opts.dm } : null,
    record: !k && p && rec ? { id: p.id, engagementId: p.engagementId, name: rec.name, title: rec.title, rel: rec.rel } : null,
    email,
    role,
    ctx: buyerCtx(i.c, me, null),
    intro: opts.intro,
    why: opts.why,
  });
}

/** A note to them from their card: the same note as every other page's (personNote). */
function noteOf(me: Pick<Me, "function">, card: Card, i: CoInfo | null, p: PersonRec | null, k: KnownPersonView | null): { m: Move; row: RadarRow } | null {
  if (!card.named) return null;
  return personNote(me, i, p, k, { name: card.label, title: card.title, rel: card.rel }, { dm: !!card.rel });
}

export function PersonCard({ at, r, onClose }: { at: HTMLElement; r: PersonRef; onClose: () => void }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const clay = useClay();
  const pipe = usePipeline(true).view;
  const { i, p, k } = useResolved(r);
  const card = useMemo(
    () => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub, how: r.how, clay: clay.status ? { on: !!clay.status.on } : null }),
    [c.me, i, p, k, r.label, r.named, r.sub, r.how, clay.status],
  );
  const band: RelBand | null = relOfWarmth(k?.warmth);
  const inPipe = !!i && (pipe?.entries ?? []).some((e) => e.company === i.c.id && !["lost", "notnow"].includes(e.stage));
  // The note is worked out on every render (not kept from the tap), so an email unlocked while it is open becomes its To.
  const [drafting, setDrafting] = useState(false);
  const draft = drafting ? noteOf(c.me, card, i, p, k) : null;
  const setDraft = (v: null) => setDrafting(!!v);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayer(box, { onEscape: () => closeRef.current(), first: (root) => root.querySelector<HTMLElement>(".pc-x") });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      if (!at.isConnected) return closeRef.current();
      const rr = at.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(400, vw - 24);
      const h = box.current?.offsetHeight ?? 420;
      const left = Math.max(12, Math.min(rr.left, vw - w - 12));
      let top = rr.bottom + 8;
      if (top + h > vh - 12 && rr.top - h - 8 > 12) top = rr.top - h - 8;
      top = Math.max(12, Math.min(top, vh - Math.min(h, vh - 24) - 12));
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [at, card]);
  const first = card.named ? card.label.split(/\s+/)[0] : null;
  const fact = (field: string) => ({ entity: "contact" as const, id: p!.id, field });
  const addPipe = async () => {
    if (!i) return;
    setBusy(true);
    const res = await pipelineAct({ type: "pipeline.add", companyIds: [i.c.id] });
    setBusy(false);
    toast(res.message || (res.ok ? "Added to your pipeline, under To reach out." : "That didn't go through. Try again."), !res.ok);
  };
  const openName = async () => {
    if (!p) return;
    const lead = (["name", "title"] as const).find((f) => p.cells[f]?.s === "locked") ?? "name";
    await ui.unlock(fact(lead));
  };
  const draftIt = () => {
    if (noteOf(c.me, card, i, p, k)) setDrafting(true);
  };
  const root = typeof document !== "undefined" ? (at.closest(".ui3") ?? document.querySelector(".ui3") ?? document.body) : null;
  if (!root) return null;
  const seenEmail = card.email.k === "value" || card.email.k === "yours" ? card.email.v : null;
  return createPortal(
    <>
      <div className="pc-scrim" aria-hidden onClick={onClose} />
      <div
        ref={box}
        className="pc u3"
        role="dialog"
        aria-modal="true"
        aria-label={card.label}
        tabIndex={-1}
        style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pc-h">
          <Av name={card.named ? card.label : ""} s={48} hid={!card.named} />
          <div className="pc-who">
            <b>{card.label}</b>
            {card.title && <span>{card.title}</span>}
            {card.co && (
              <span className="pc-co">
                {card.co.locked ? <Ic n="lock" /> : <Ic n="building" />}
                {card.co.words}
              </span>
            )}
          </div>
          <button type="button" className="m-iconbtn sm plain pc-x" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>

        {(card.rel || band || card.member) && (
          <div className="pc-chips">
            {card.rel && <span className="m-chip sm forest">{card.rel}</span>}
            {band && <span className={`m-rel ${band.toLowerCase()}`}>{band}</span>}
            {card.member && <span className="m-chip sm cobalt">Fellow fractional on Merlin</span>}
          </div>
        )}

        {card.how.length > 0 && (
          <div className="pc-sec">
            <p className="m-eyebrow muted">{k ? "How you know them" : "Your way in"}</p>
            {card.how.map((h) => (
              <p key={h} className="pc-how">
                <Ic n={k ? "network" : "route"} />
                <span>{h}</span>
              </p>
            ))}
          </div>
        )}

        <dl className="pc-sec pc-dl">
          {card.nameLock && (
            <div>
              <dt>Name and title</dt>
              <dd>
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void openName()}>
                  <Ic n="lock" />
                  Open name and title · {card.nameLock.price} credit
                </button>
                <small>One credit opens both. Merlin asks before it spends.</small>
              </dd>
            </div>
          )}
          <ContactRow label="Email" field="email" v={card.email} card={card} p={p} who={first} />
          <ContactRow label="Phone" field="phone" v={card.phone} card={card} p={p} who={first} />
          <ContactRow label="LinkedIn" field="linkedin" v={card.linkedin} card={card} p={p} who={first} />
        </dl>

        {card.addThem !== false && (
          <div className="pc-sec">
            <p className="m-small">Merlin has no record of them at {card.co?.words} yet.</p>
            <button type="button" className="m-give" onClick={() => (onClose(), ui.openAdd({ companyId: card.co!.id, mode: "person" }))}>
              <Ic n="plus" />
              Add them{card.addThem ? ` · ${EARN_WORDS[card.addThem]}` : ""}
            </button>
          </div>
        )}

        {say !== null && card.member && (
          <div className="pc-sec pc-say">
            <label className="m-small" htmlFor="pc-say">
              Your message to {first ?? "them"} on Merlin
            </label>
            <textarea id="pc-say" rows={4} value={say} onChange={(e) => setSay(e.target.value)} placeholder={`Hi ${first ?? "there"},`} />
            <div className="pc-acts">
              <button
                type="button"
                className="m-btn m-btn-primary m-btn-sm"
                disabled={busy || say.trim().length < 2}
                onClick={async () => {
                  setBusy(true);
                  const res = await ui.act({ type: "message.connect", memberId: card.member!, text: say.trim() } as never, { quiet: true });
                  setBusy(false);
                  if (!res.ok) return;
                  setSay(null);
                  toast(`Sent to ${first ?? "them"} on Merlin.`, false, { action: { label: "Open Messages", onClick: () => c.openPage("messages") } });
                }}
              >
                <Ic n="send" />
                Send on Merlin
              </button>
              <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setSay(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="pc-acts pc-foot">
          {card.acts.message === "merlin" && say === null && (
            <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => setSay("")}>
              <Ic n="chat" />
              Message on Merlin
            </button>
          )}
          {card.acts.message === "draft" && (
            <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={draftIt} title="Opens a drafted note in your voice. Nothing goes out until you send it.">
              <Ic n="send" />
              Draft a note
            </button>
          )}
          {(card.acts.message === "gmail" || (card.acts.message === "merlin" && seenEmail)) && seenEmail && (
            <a className="m-btn m-btn-secondary m-btn-sm" href={gmailLink(seenEmail, "", "")} target="_blank" rel="noopener noreferrer" title="Opens a new email in your own Gmail. Nothing is sent until you send it.">
              <Ic n="mail" />
              Open in my Gmail
            </a>
          )}
          {card.acts.pipeline &&
            (inPipe ? (
              <span className="m-btn m-btn-done m-btn-sm">
                <Ic n="check" />
                In pipeline
              </span>
            ) : (
              <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void addPipe()}>
                <Ic n="plus" />
                Add to pipeline
              </button>
            ))}
          {card.acts.openCo && i && c.record?.info.c.id !== i.c.id && (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => (onClose(), c.openCompany(i.c.id))}>
              {i.c.hidden ? "See what opens the company" : "Open the company"}
              <Ic n="arrow" />
            </button>
          )}
        </div>
        <p className="m-small pc-note">{card.co?.locked ? "This company is locked: its people open with it. Nothing is spent until you say yes." : "Only you see how you know someone. Merlin never sends anything for you."}</p>
      </div>
      {draft && <DraftSheet draft={draft} to={{ name: card.label, role: card.title }} hideWarmth={!band} onClose={() => setDraft(null)} onAgent={() => (setDraft(null), onClose(), c.openPage("agent"))} />}
    </>,
    root,
  );
}

/**
 * The drafted note (MoveNote's NoteSheet): in the member's voice, opened in their mail or copied; nothing is sent without their tap.
 * `facts`: the note's facts as the page has them (a note to whoever decides, with nobody named yet). `to` null: nobody named.
 */
export function DraftSheet({ draft, to, hideWarmth, onClose, onAgent, facts }: { draft: { m: Move; row: RadarRow }; to: { name: string; role: string | null } | null; hideWarmth: boolean; onClose: () => void; onAgent: () => void; facts?: NoteFacts | null }) {
  const c = useApp();
  const toast = useToast();
  const google = draft.m.way.kind === "know" ? draft.m.way.person.google : false;
  const who = to ? { to: { ...to, google } } : {};
  return (
    <NoteSheet
      key={draft.m.id + (to?.name ?? "")}
      m={draft.m}
      row={draft.row}
      me={c.me}
      facts={facts}
      hideWarmth={hideWarmth}
      // One note a person: Warm Paths, the company page and this card open the same one, as the member left it.
      personKey={to ? personDraftKey(draft.m.id, to.name) : null}
      sentLabel="Mark as sent"
      onClose={onClose}
      sendAs={{ effect: { type: "pipeline.sent", companyId: draft.m.id, from: "network", intro: false, channel: "email", ...who }, kind: "network", onGmailSent: () => void loadPipeline(true) }}
      onUsed={() => void pipelineAct({ type: "pipeline.sent", companyId: draft.m.id, from: "network", intro: false, ...who })}
      // Mark as sent: the deal to Sent (made there when there is none), the touch logged, "Moved to Sent." with Undo.
      onSent={(ch) => (ch === "merlin" ? undefined : void markAsSent(toast, { type: "pipeline.sent", companyId: draft.m.id, from: "network", intro: false, ...who }), onClose())}
      onClaude={onAgent}
    />
  );
}

/** Draft a note, straight from a list row: to the person the row names (someone the member knows, else who decides there). */
export function DraftBtn({ r, className = "", children }: { r: PersonRef | null; className?: string; children: ReactNode }) {
  const c = useApp();
  const empty: PersonRef = { companyId: null };
  const { i, p, k } = useResolved(r ?? empty);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r?.label, named: r?.named, sub: r?.sub }), [c.me, i, p, k, r?.label, r?.named, r?.sub]);
  const n = r ? noteOf(c.me, card, i, p, k) : null;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!n}
        aria-label={n ? `Draft a note to ${card.label}` : "Draft a note"}
        title={n ? `Draft a note to ${card.label} in your voice. Nothing goes out until you send it.` : "Nobody named here yet to write to. Open the company to see who decides."}
        onClick={(e) => (e.stopPropagation(), setOpen(true))}
      >
        {children}
      </button>
      {open && n && <DraftSheet draft={n} to={{ name: card.label, role: card.title }} hideWarmth={!relOfWarmth(k?.warmth)} onClose={() => setOpen(false)} onAgent={() => (setOpen(false), c.openPage("agent"))} />}
    </>
  );
}

/**
 * The drafted note to a person a page names (Warm Paths' "Discuss opportunity" to someone the member knows who decides):
 * the same note as their card's Draft a note. `onNone`: nobody to write to was found by that name.
 */
export function PersonDraftSheet({ r, onClose, onNone }: { r: PersonRef; onClose: () => void; onNone: () => void }) {
  const c = useApp();
  const { i, p, k } = useResolved(r);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub }), [c.me, i, p, k, r.label, r.named, r.sub]);
  const n = noteOf(c.me, card, i, p, k);
  const none = !n;
  useEffect(() => {
    if (none) onNone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
  if (!n) return null;
  return <DraftSheet draft={n} to={{ name: card.label, role: card.title }} hideWarmth={!relOfWarmth(k?.warmth)} onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
}

/** One contact line: the value, the price to open it, Find with Clay, or Add it for a credit. */
function ContactRow({ label, field, v, card, p, who }: { label: string; field: "email" | "phone" | "linkedin"; v: Contact; card: Card; p: PersonRec | null; who: string | null }) {
  const ui = useUi();
  const fact = p ? { entity: "contact" as const, id: p.id, field } : null;
  const clayFor = field !== "linkedin" && card.clay[field] && p ? field : null;
  const addRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  let body: ReactNode;
  if (v.k === "value" || v.k === "yours")
    body = (
      <>
        {field === "linkedin" ? (
          <a className="pc-link" href={v.v} target="_blank" rel="noopener noreferrer">
            Their LinkedIn
            <Ic n="link" />
          </a>
        ) : (
          <span className="pc-v">{v.v}</span>
        )}
        {v.k === "yours" && <small>From your own contacts</small>}
        {v.k === "value" && verifiedWords(v.vat) && <small className="pc-vat">{verifiedWords(v.vat)}</small>}
        {v.k === "value" && v.confirm && fact && (
          <button
            type="button"
            className={v.confirm === "free" ? "m-link pc-confirm" : `m-give${v.confirm === "later" ? " later" : ""}`}
            disabled={busy}
            title={v.confirm === "free" ? "Says it's right, for everyone. It earns nothing this time." : v.confirm === "later" ? "Confirming earns a credit once your own seat here is checked." : "Confirming it earns you 1 credit."}
            onClick={async () => {
              setBusy(true);
              await ui.act({ type: "verify", ...fact });
              setBusy(false);
            }}
          >
            {v.confirm === "free" ? (
              "Confirm it's right"
            ) : (
              <>
                <Ic n="check" />
                Confirm · {v.confirm === "later" ? EARN_WORDS.later : "+1"}
              </>
            )}
          </button>
        )}
      </>
    );
  else if (v.k === "locked")
    body = (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => fact && void ui.unlock(fact)} title="Merlin asks before it spends, and you can undo it.">
        <Ic n="lock" />
        Open · {v.price} credit
      </button>
    );
  else if (v.k === "after") body = <small>{v.what === "name" ? "Opens after their name" : "Opens with the company"}</small>;
  else if (v.k === "add")
    body = (
      <button ref={addRef} type="button" className="m-give" aria-label={`Add ${who ? `${who}'s` : "their"} ${label.toLowerCase()}${v.earn ? `, ${EARN_WORDS[v.earn]}` : ""}`} onClick={() => fact && addRef.current && ui.edit(addRef.current, fact)}>
        <Ic n="plus" />
        Add it{v.earn ? ` · ${EARN_WORDS[v.earn]}` : ""}
      </button>
    );
  else body = <small>Not on file</small>;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {clayFor && p ? (
          <ClayFill kind="p" id={p.id} field={clayFor} label={label} who={who} cell={p.cells[clayFor]} note={field === "email" || !card.clay.email}>
            {body}
          </ClayFill>
        ) : (
          body
        )}
      </dd>
    </div>
  );
}

/** A person's email and phone as lines of their own (the company page's people): the same rules and actions as the card. */
export function PersonContacts({ r, profile = false }: { r: PersonRef; /** Their public profile too (the company page's people). */ profile?: boolean }) {
  const c = useApp();
  const clay = useClay();
  const { i, p, k } = useResolved(r);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub, clay: clay.status ? { on: !!clay.status.on } : null }), [c.me, i, p, k, r.label, r.named, r.sub, clay.status]);
  const first = card.named ? card.label.split(/\s+/)[0] : null;
  return (
    <dl className="pc-dl pc-inline">
      <ContactRow label="Email" field="email" v={card.email} card={card} p={p} who={first} />
      <ContactRow label="Phone" field="phone" v={card.phone} card={card} p={p} who={first} />
      {profile && <ContactRow label="LinkedIn" field="linkedin" v={card.linkedin} card={card} p={p} who={first} />}
    </dl>
  );
}

/** Give-to-get chips on a list row: "Add Owen's email · +1 credit" opens the fact editor in place; "Confirm revenue · +1 credit" confirms the value shown. At most two. */
export function GiveChips({ gives, className = "" }: { gives: Give[]; className?: string }) {
  const ui = useUi();
  if (!gives.length) return null;
  return (
    <span className={`m-gives ${className}`}>
      {gives.map((g) => (
        <GiveChip key={`${g.kind}.${g.t.id}.${g.t.field}`} g={g} onAdd={(el) => ui.edit(el, g.t)} onConfirm={() => void ui.act({ type: "verify", ...g.t })} />
      ))}
    </span>
  );
}
function GiveChip({ g, onAdd, onConfirm }: { g: Give; onAdd: (el: HTMLElement) => void; onConfirm: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [done, setDone] = useState(false);
  const what = g.kind === "confirm" ? "Confirming" : "Adding";
  return (
    <button
      ref={ref}
      type="button"
      className={`m-give sm${g.earn === "later" ? " later" : ""}`}
      disabled={done}
      title={`${g.kind === "confirm" && g.v ? `Is it right? ${g.v}. ` : ""}${g.earn === "later" ? `${what} this earns a credit once your seat here is checked.` : `${what} this earns 1 credit.`}`}
      aria-label={`${g.label}${g.kind === "confirm" && g.v ? `: ${g.v}` : ""}, ${EARN_WORDS[g.earn]}`}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (g.kind === "confirm") {
          setDone(true);
          onConfirm();
        } else if (ref.current) onAdd(ref.current);
      }}
    >
      <Ic n={g.kind === "confirm" ? "check" : "plus"} />
      {g.label} · {EARN_WORDS[g.earn]}
    </button>
  );
}

/** Back from Clay's sign-in on a page of the new design: say how it went (the card's Connect Clay comes back here). */
export function useClayBack() {
  const toast = useToast();
  useEffect(() => {
    let live = true;
    void import("../clayClient").then((m) => {
      const n = live ? m.takeClayNotice() : null;
      if (n) {
        toast(m.CLAY_NOTICE_WORDS[n], n !== "connected");
        void m.loadClay(true);
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
