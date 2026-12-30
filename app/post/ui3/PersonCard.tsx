"use client";

/**
 * One person view for the new design's lists (My Network, Companies, Warm Paths, Crystal
 * Ball, the company page in both its views): a popover on wider screens, a sheet on phones. It shows
 * what the page already has, by the rules in personModel.ts cardOf:
 *
 *   who they are     their name and title as the plan allows (the record's own cells), the company (a
 *                    locked one described, never named)
 *   how long         tenure from a start date on file, else "Start date not on file" (tenureLine)
 *   why they matter  as a warm path in or a direct path in (whyTheyMatter): someone the member knows, a
 *                    fellow fractional, who decides, the hiring leader, who the role reports to
 *   contact status   one of three states for the email, each with its one action (contactState):
 *                    "You have their email" (Draft a note, Open in Gmail), "Merlin has their email" (the
 *                    record's own unlock: it quotes, asks first, offers Undo), "Not on Merlin yet"
 *                    (Enrich with Clay; Connect Clay in Settings; or why Clay can't be used, plainly;
 *                    or Add the company's website). A phone: shown, unlock it, or "Phone not on file"
 *                    (Clay finds emails only). A Clay lookup shows its progress, and what it finds
 *                    lands here without a reload.
 *
 * Open in Gmail only with their email on file for the member: Gmail's compose window with To, the
 * subject and the drafted note (lib/moveNote.ts gmailLink). Without it: "No email on file for <first
 * name>". Copy note is always there. Nothing goes out without the member's tap.
 *
 * PersonBtn: the avatar or name chip that opens it.
 */
import { onlyYou } from "@/lib/policy/words";
import type { Pic } from "@/lib/avatar";
import { useDraftedPing } from "../evidence/useDrafted";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import type { PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import type { RadarRow } from "@/lib/radar/types";
import type { Me } from "@/lib/tableTypes";
import type { Move } from "@/lib/moves";
import { buyerCtx, fromGoogle, personNoteMove } from "@/lib/moves";
import { companyStory, peerTieOf } from "@/lib/outreachStory";
import { noteAsks, draftNote, gmailLink, noteFacts, type NoteFacts } from "@/lib/moveNote";
import { tieOf } from "@/lib/warmNote";
import { normalizeHq } from "@/lib/geo";
import { verifiedWords } from "@/lib/confirmWords";
import { useToast } from "../../ui/shared";
import { useApp } from "../shell/pages";
import { ContactUnlock, Plus, useLayer, useUi } from "../ui";
import { useKnown } from "../network/usePaths";
import { addTargets, askSent, loadPipeline, markAsSent, pipelineAct, useAddingTargets, usePipeline } from "../pipelineStore";
import { pipeAddedToast } from "./data";
import { clayValueOf, useClay } from "../clayClient";
import { ClayAdd, ClayButton, ClayFill, ClaySource, ENRICH_EMAIL, useClayFind } from "../clay/Clay";
import { clayContactId, type ClayKind } from "@/lib/clay/types";
import { copyText } from "../hooks";
import { usePersonDraft } from "../personDraftStore";
import { FindOnLinkedIn, heldEmailWords, noEmailWords } from "../NoEmail";
import { SentButtons, sentHead, useSentAsk } from "../SentAsk";
import { useRecipientEmail } from "../recipient";
import { shown, type CoInfo } from "../model";
import { Ic } from "./icons";
import { Av } from "./parts";
import { coTitle, openRole, relOfWarmth, type RelBand } from "./model";
import { personDraftKey } from "@/lib/personDrafts";
import { cardOf, creditsWord, earnAmt, earnMark, spendMark, contactHead, contactState, contactSub, earnOf, tenureLine, whyTheyMatter, type Card, type CardCo, type ClayNever, type Contact, type ContactState, type Earn, type Give, type WhyIn } from "./personModel";
import { contactDecides, isLeaderTitle, nameKey, seatOfName } from "./coIntel";
import { useAddThem, type AddThemIn } from "./AddConfirm";
import { addedWords } from "./addConfirmModel";
import { CO_ACT_WORDS } from "./coActs";
import { YOUR_CLIENT, askedOf, clientOf, dealOf, dealStep, dealWord, pastTarget } from "./dealState";
import { NextStepSheet } from "./NextStep";
import { isOpen } from "@/lib/pipeline";

const NoteSheet = onDemand((loading) => dynamic(() => import("../MoveNote").then((m) => m.NoteSheet), { ssr: false, loading }));
/** Its code, before anyone taps. Asked for from this file: the build cuts the files by who asks. */
export const noteAhead = (): Promise<unknown> => (typeof window !== "undefined" ? import("../MoveNote") : Promise.resolve());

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
  /** Why they matter as a way in, as the page knows it (the company page: who the role reports to, who decides). */
  why?: WhyIn | null;
  /** The page's tags for them (the company page: decides, top, hiring), for Add them's relationship. */
  tags?: readonly string[];
  /** The page has every detail of theirs to fix, confirm or report: the card's own way there. */
  onDetails?: () => void;
}

/** Who Add them adds, from the card: the same input opens the sheet, words its button and the Clay box's one tap. */
export const addInOf = (card: Card, r: PersonRef, k: KnownPersonView | null): AddThemIn | null =>
  card.co ? { companyId: card.co.id, company: card.co.words, own: !!card.co.own, name: card.named ? card.label : null, title: card.title, rel: card.rel, tags: r.tags ?? (r.why?.top ? ["top"] : []), known: k, knownKey: k?.key ?? null } : null;

/** The company as the card may show it. */
export function cardCo(i: CoInfo): CardCo {
  const g = normalizeHq(shown(i.c.cells.hq));
  return { id: i.c.id, words: coTitle(i), locked: !!i.c.hidden, own: !!i.c.added || i.engs.some((e) => e.yours), country: g.country, region: g.region };
}

/** The record and the member's own contact a ref points at. */
export function useResolved(r: PersonRef): { i: CoInfo | null; p: PersonRec | null; k: KnownPersonView | null; e: CoInfo["people"][number]["e"]; /** Not someone they know: "You invited them on LinkedIn". */ fact: string | null } {
  const c = useApp();
  const known = useKnown().known;
  return useMemo(() => {
    const people = known?.people ?? [];
    let k = r.knownKey ? people.find((x) => x.key === r.knownKey) ?? null : null;
    // Someone on a path by name: the member's own contact of that name (at that company first), wherever they work.
    // Names compared loosely (case, accents, spacing); a contact Merlin couldn't place at a company still matches by name there.
    const nk = r.named && r.label ? nameKey(r.label) : "";
    const same = (x: KnownPersonView) => !x.away && nameKey(x.name) === nk;
    if (!k && nk) k = people.find((x) => same(x) && (!r.companyId || x.company === r.companyId)) ?? people.find((x) => same(x) && (!r.companyId || !x.company)) ?? null;
    const coId = r.companyId ?? k?.company ?? null;
    const i = coId ? c.byId.get(coId) ?? null : null;
    const recId = r.recordId ?? k?.record ?? null;
    let hit = i && recId ? i.people.find((x) => x.p.id === recId) ?? null : null;
    if (!hit && i && nk) hit = i.people.find((x) => x.p.cells.name?.s === "value" && nameKey(x.p.cells.name.v) === nk) ?? null;
    if (!k && hit) {
      const hk = nameKey(hit.p.cells.name?.s === "value" ? hit.p.cells.name.v : "");
      k = people.find((x) => x.record === hit!.p.id) ?? (hk ? people.find((x) => !x.away && nameKey(x.name) === hk && (!x.company || x.company === i!.c.id)) ?? null : null);
    }
    return { i, p: hit?.p ?? null, k, e: hit?.e ?? null, fact: !k && hit ? known?.invited?.find((x) => x.record === hit!.p.id)?.fact ?? null : null };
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
 * The one drafted note for a person (lib/moves personNoteMove), on every page: the company page, Companies,
 * Warm Paths and My Network write the same note to the same person. Someone the member knows ("know", or a first
 * touch when they haven't met), else the person on the record ("buyer"). To is any address the member can see: their
 * own contacts first, else an email they unlocked. The open role in the member's function is the "why now". Null at a
 * locked company.
 */
export function personNote(
  me: Pick<Me, "function" | "proof">,
  i: CoInfo | null,
  p: PersonRec | null,
  k: KnownPersonView | null,
  rec: { name: string; title: string | null; rel: string | null } | null,
  opts: {
    intro?: boolean;
    why?: string | null;
    /** An address the member's own Clay found for them (private to the member). */
    email?: string | null;
    /** The card's signal as a clause after the company's name, and the member's recent work: the warm note's (lib/warmNote.ts). */
    signal?: string | null;
    recent?: string | null;
  } = {},
): { m: Move; row: RadarRow } | null {
  if (!i || i.c.hidden) return null;
  const em = p?.cells.email;
  const email = k?.email || (em?.s === "value" && em.v ? em.v : opts.email || (em?.s === "locked" ? "locked" : null));
  const r = openRole(i, me.function ?? null);
  const role = r && r.mine ? { seatId: r.e.id, title: r.title } : null;
  // A seat of theirs at this company: a peer's note (lib/outreachStory.ts peerNote), on their card as on every page.
  const held = k ? seatOfName(i, k.name) : null;
  return personNoteMove({
    company: { id: i.c.id, name: i.c.name },
    // Someone in the member's own network: the dated tie on file and where they came from, for the warm note and its no-email line.
    known: k
      ? { name: k.name, title: k.title, email: k.email, warmth: k.warmth, last: k.last, why: k.why, google: fromGoogle(k.src), dm: contactDecides(k.title, i, me.function), warm: tieOf(k), src: [...k.src], ...(k.gsrc?.length ? { gsrc: [...k.gsrc] } : {}), profile: k.profile, record: k.record }
      : null,
    record: !k && p && rec ? { id: p.id, engagementId: p.engagementId, name: rec.name, title: rec.title, rel: rec.rel } : null,
    email,
    role,
    ctx: buyerCtx(i.c, me, null),
    intro: opts.intro,
    why: opts.why,
    seat: held ? { id: held.id, fn: held.fn, now: held.active, ...(held.undated ? { undated: true as const } : {}) } : null,
    tie: k ? peerTieOf(k) : undefined,
    signal: opts.signal ?? null,
    recent: opts.recent ?? null,
    // What the note is written from (lib/outreachStory.ts): the company's triggers and facts on the member's own record.
    story: companyStory(i.c, null, me.function ?? null, Date.now(), { proof: me.proof ?? null }),
  });
}

/** A note to them from their card: the same note as every other page's (personNote). `email`: an address the member's own Clay found. */
function noteOf(me: Pick<Me, "function" | "proof">, card: Card, i: CoInfo | null, p: PersonRec | null, k: KnownPersonView | null, email: string | null = null): { m: Move; row: RadarRow } | null {
  if (!card.named) return null;
  return personNote(me, i, p, k, { name: card.label, title: card.title, rel: card.rel }, { email });
}

/**
 * The popover (wider screens) or sheet (phones) every person view sits in: placed beside the name that opened it,
 * Escape and the scrim close it. `dep`: re-place it when its content changes height.
 */
export function PopCard({ at, label, onClose, dep, children, after }: { at: HTMLElement; label: string; onClose: () => void; dep?: unknown; children: ReactNode; /** Drawn instead of the card while it is open (a sheet the card opened, e.g. the drafted note): the card steps aside, and comes back when it closes. */ after?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const asideRef = useRef(false);
  asideRef.current = !!after;
  // While a sheet it opened is up, Escape is the sheet's: the card waits under it.
  useLayer(box, { onEscape: () => (asideRef.current ? undefined : closeRef.current()), first: (root) => root.querySelector<HTMLElement>(".pc-x") });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      if (!at.isConnected) return closeRef.current();
      const rr = at.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(420, vw - 24);
      const h = box.current?.offsetHeight ?? 420;
      const left = Math.max(12, Math.min(rr.left, vw - w - 12));
      let top = rr.bottom + 8;
      if (top + h > vh - 12 && rr.top - h - 8 > 12) top = rr.top - h - 8;
      top = Math.max(12, Math.min(top, vh - Math.min(h, vh - 24) - 12));
      setPos((p) => (p && p.top === top && p.left === left ? p : { top, left }));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    // The card fills in after it opens (contact details, the way in): placed again as it grows, so its foot never runs
    // off the bottom of the screen (UX-18).
    const ro = typeof ResizeObserver !== "undefined" && box.current ? new ResizeObserver(() => place()) : null;
    if (ro && box.current) ro.observe(box.current);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [at, dep]);
  const root = typeof document !== "undefined" ? (at.closest(".ui3") ?? document.querySelector(".ui3") ?? document.body) : null;
  if (!root) return null;
  return createPortal(
    <>
      {!after && <div className="pc-scrim" aria-hidden onClick={onClose} />}
      <div ref={box} className="pc u3" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} hidden={!!after} style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
      {after}
    </>,
    root,
  );
}

/** The person view's header: avatar, name (or what they are), title, company, close. */
export function PcHead({ name, named, title, co, onClose, pic }: { name: string; named: boolean; title: string | null; co: CardCo | null; onClose: () => void; pic?: Pic | null }) {
  return (
    <div className="pc-h">
      <Av name={named ? name : ""} s={48} hid={!named} pic={named ? pic : null} />
      <div className="pc-who">
        <b>{name}</b>
        {title && <span>{title}</span>}
        {co && (
          <span className="pc-co">
            {co.locked ? <Ic n="lock" /> : <Ic n="building" />}
            {co.words}
          </span>
        )}
      </div>
      <button type="button" className="m-iconbtn sm plain pc-x" aria-label="Close" onClick={onClose}>
        <Ic n="x" />
      </button>
    </div>
  );
}

/** Who they are, how long they have been there, and why they matter as a way in. */
export function PcAbout({ role, tenure, why }: { role: string | null; tenure: string; why: string[] }) {
  return (
    <div className="pc-sec pc-about" data-pc="about">
      <dl className="pc-dl">
        <div>
          <dt>What they do</dt>
          <dd>{role ?? "Title not on file"}</dd>
        </div>
        <div>
          <dt>How long</dt>
          <dd data-tenure>{tenure}</dd>
        </div>
      </dl>
      <p className="m-eyebrow muted pc-why-h">Why they matter</p>
      <ul className="pc-why">
        {why.map((w) => (
          <li key={w}>
            <Ic n={/^A warm path/.test(w) ? "network" : /^A direct path/.test(w) ? "route" : "info"} />
            <span>{w}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The note to them as it reads now (the member's own version when they changed it): what Open in Gmail and Copy note carry. */
function useNoteText(me: Me, draft: { m: Move; row: RadarRow } | null, name: string | null): { subject: string; body: string; to: string | null; help: boolean; facts?: { field?: string | null }[] | null } | null {
  const key = draft && name ? personDraftKey(draft.m.id, name) : null;
  const kept = usePersonDraft(key);
  const out = useMemo(() => {
    if (!draft) return null;
    const f = noteFacts(draft.m, draft.row, me, typeof window === "undefined" ? "" : window.location.origin);
    if (!f) return null;
    const d = draftNote(f, me.voice ?? null);
    // Not enough to make it relevant yet (lib/outreachStory.ts): no note to copy or open; the sheet says what is missing.
    if (d.gate && !kept.draft) return null;
    return { subject: kept.draft?.subject ?? d.subject, body: kept.draft?.body ?? d.body, to: f.to?.email ?? null, help: noteAsks(f), facts: d.gate ? null : d.facts ?? null };
  }, [draft, me, kept.draft]);
  // "Used in N drafts this week" on a ready case study the note leans on (Evidence Bank).
  useDraftedPing(out?.facts, draft && !draft.m.hidden ? draft.m.id : null);
  return out;
}

export function PersonCard({ at, r, onClose }: { at: HTMLElement; r: PersonRef; onClose: () => void }) {
  const c = useApp();
  const ui = useUi();
  const addThem = useAddThem();
  const toast = useToast();
  const clay = useClay();
  const pipe = usePipeline(true).view;
  const { i, p, k, fact: liFact } = useResolved(r);
  const card = useMemo(
    () => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub, how: r.how?.length || !liFact ? r.how : [liFact], clay: clay.status ? { on: !!clay.status.on } : null }),
    [c.me, i, p, k, r.label, r.named, r.sub, r.how, liFact, clay.status],
  );
  const band: RelBand | null = relOfWarmth(k?.warmth);
  const adding = useAddingTargets();
  const client = clientOf(c.me, i?.c.id);
  const inPipe = !!i && (adding.has(i.c.id) || (pipe?.entries ?? []).some((e) => e.company === i.c.id && !["lost", "notnow"].includes(e.stage)));
  // The contact states, with what the member's own Clay found: a value it finds lands here without a reload.
  const emailS = stateOf(card, "email", clay, i, p);
  const phoneS = stateOf(card, "phone", clay, i, p);
  const email = emailS.k === "have" ? emailS.v : null;
  // The note is worked out on every render (not kept from the tap), so an email unlocked or found while it is open becomes its To.
  const [drafting, setDrafting] = useState(false);
  const note = useMemo(() => noteOf(c.me, card, i, p, k, email), [c.me, card, i, p, k, email]);
  const text = useNoteText(c.me, note, card.named ? card.label : null);
  const draft = drafting ? note : null;
  const setDraft = (v: null) => setDrafting(!!v);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A note went to this person already, or they were asked for an intro: their card opens the deal's next step, never a first note again.
  const deal = i ? dealOf(pipe?.entries, i.c.id) : null;
  const sentTo = askedOf(deal)?.by ?? (pastTarget(deal) && isOpen(deal!.stage) ? deal!.to.name : null);
  const live = !!sentTo && card.named && nameKey(sentTo) === nameKey(card.label);
  const [step, setStep] = useState(false);
  const first = card.named ? card.label.split(/\s+/)[0] : null;
  const fact = (field: string) => ({ entity: "contact" as const, id: p!.id, field });
  const addPipe = async () => {
    if (!i) return;
    // Optimistic (pipelineStore addTargets): "In pipeline" at once, rolled back with the reason on a refusal.
    const res = await addTargets([i.c.id]);
    pipeAddedToast(toast, res.ok ? res : { ...res, message: `${res.message || "That didn't go through."} It is not in your pipeline yet.` }, { id: i.c.id, openCompany: (id) => (onClose(), c.openCompany(id)) });
  };
  const openName = async () => {
    if (!p) return;
    const lead = (["name", "title"] as const).find((f) => p.cells[f]?.s === "locked") ?? "name";
    await ui.unlock(fact(lead));
  };
  const draftIt = () => {
    if (note) setDrafting(true);
  };
  // Open in Gmail: To, the subject and the note as it reads now; only with their email on file for the member.
  const gmail = email && text ? gmailLink(email, text.subject, text.body) : null;
  // The note used from the card (copied, or copied for LinkedIn): nothing is recorded until the member says it went.
  // The question takes the card's foot; closed with it open, the bar asks (SentAsk.tsx).
  const sentAsk = useSentAsk(() => i && note && markAsSent(toast, { type: "pipeline.sent", companyId: i.c.id, from: "network", intro: !!text?.help, to: { name: card.label, role: card.title, google: note.m.way.kind === "know" && note.m.way.person.google } }), onClose);
  const used = (before = "") => {
    if (i && !i.c.hidden && note) sentAsk.ask(before);
  };
  const copyNote = async () => {
    if (!text) return;
    const ok = await copyText(`${text.subject}\n\n${text.body}`);
    if (ok) used("Note copied.");
    else toast("That didn't copy. Select the note and copy it yourself.", true);
  };
  const why = whyTheyMatter({
    known: k ? { why: k.why } : null,
    rel: card.rel,
    title: card.title,
    leader: isLeaderTitle(card.title) || /^(decision maker|hiring for the seat)$/i.test(card.rel ?? ""),
    member: !!card.member,
    ...(r.why ?? {}),
  });
  // What Add them adds: the same input opens the sheet and words the button, so its total is the sheet's.
  const addIn = addInOf(card, r, k);
  const tenure = tenureLine(p?.cells.start?.s === "value" ? p.cells.start.v : null, null);
  return (
    <PopCard
      at={at}
      label={card.label}
      onClose={sentAsk.close}
      dep={`${card.label}|${emailS.k}|${phoneS.k}|${say !== null}|${sentAsk.open}`}
      after={step && i ? <NextStepSheet id={i.c.id} rec={null} onClose={() => setStep(false)} /> : draft && <DraftSheet draft={draft} to={{ name: card.label, role: card.title }} hideWarmth={!band} onClose={() => setDraft(null)} onAgent={() => (setDraft(null), onClose(), c.openPage("agent"))} />}
    >
      <PcHead name={card.label} named={card.named} title={card.title} co={card.co} onClose={sentAsk.close} />

      {(card.rel || band || card.member) && (
        <div className="pc-chips">
          {card.rel && <span className="m-chip sm forest">{card.rel}</span>}
          {band && <span className={`m-rel ${band.toLowerCase()}`}>{band}</span>}
          {card.member && <span className="m-chip sm cobalt">Fellow fractional on Merlin</span>}
        </div>
      )}

      <PcAbout role={card.title ?? card.rel} tenure={tenure} why={why} />

      {card.how.length > 0 && (
        <div className="pc-sec">
          <p className="m-eyebrow muted">{k ? "How you know them" : liFact && !r.how?.length ? "On LinkedIn" : "Your warm path"}</p>
          {card.how.map((h) => (
            <p key={h} className="pc-how">
              <Ic n={k ? "network" : "route"} />
              <span>{h}</span>
            </p>
          ))}
        </div>
      )}

      <div className="pc-sec pc-contact" data-pc="contact">
        <p className="m-eyebrow muted">How to reach them</p>
        {card.nameLock && (
          <div className="pc-st" data-state="unlock">
            <b>Name and title: on Merlin, unlock it</b>
            <small>One credit opens both. Merlin asks before it spends.</small>
            <span className="pc-st-a">
              <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void openName()}>
                <Ic n="lock" />
                Unlock name and title · <span {...spendMark(card.nameLock.price)}>{creditsWord(card.nameLock.price)}</span>
              </button>
            </span>
          </div>
        )}
        <ContactBlock s={emailS} card={card} p={p} i={i} first={first} onOpenName={() => void openName()} use={note ? <UseIt onClick={draftIt} who={first} /> : null} addIn={!p && card.addThem !== false ? addIn : null} />
        <ContactBlock s={phoneS} card={card} p={p} i={i} first={first} onOpenName={() => void openName()} />
        {(card.linkedin.k === "value" || card.linkedin.k === "yours" || card.linkedin.k === "locked") && (
          <dl className="pc-dl pc-li">
            <ContactRow label="LinkedIn" field="linkedin" v={card.linkedin} card={card} p={p} who={first} />
          </dl>
        )}
      </div>

      {card.addThem !== false && (
        <div className="pc-sec">
          <p className="m-small">Merlin has no record of them at {card.co?.words} yet.</p>
          <button
            type="button"
            className="add"
            data-add-them
            {...earnMark((addIn && addThem.words(addIn))?.amt ?? earnAmt(card.addThem), (addIn && addThem.words(addIn))?.words ?? "Add them")}
            onClick={() => (onClose(), addThem.open(addIn!))}
          >
            + {(addIn && addThem.words(addIn))?.words ?? "Add them"}
            <Plus n={((addIn && addThem.words(addIn))?.amt ?? earnAmt(card.addThem))?.credits} />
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

      {sentAsk.open ? (
        <div className="pc-foot sa-m" data-sent-ask>
          <h3 className="m-h3">{sentHead(first)}</h3>
          <SentButtons look="m" onYes={sentAsk.yes} onNotYet={sentAsk.notYet} />
        </div>
      ) : (
      <div className="pc-acts pc-foot">
        {card.acts.message === "merlin" && say === null && (
          <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => setSay("")}>
            <Ic n="chat" />
            Message on Merlin
          </button>
        )}
        {note && (
          <button type="button" className={`m-btn m-btn-sm ${card.acts.message === "merlin" ? "m-btn-secondary" : "m-btn-primary"}`} onClick={live ? () => setStep(true) : draftIt} title="Opens a drafted note in your voice. Nothing goes out until you send it.">
            <Ic n="send" />
            {(live && dealStep(deal)) || (first ? `Write to ${first}` : "Write a note")}
          </button>
        )}
        {!live && (
          <>
            {gmail ? (
              <a className="m-btn m-btn-secondary m-btn-sm" href={gmail} target="_blank" rel="noopener noreferrer" data-gmail onClick={() => used()} title="Opens Gmail with their email, the subject and your note filled in. Nothing is sent until you send it.">
                <Ic n="mail" />
                Open in Gmail
              </a>
            ) : note ? (
              <>
                <span className="pc-noemail" data-noemail>
                  <Ic n="mail" />
                  {emailS.k === "unlock" ? heldEmailWords(first) : noEmailWords(first)}
                </span>
                {/* No email: find them on LinkedIn with the note copied (owner audit 2026-12-03). Adding their email is the email line's "Add it". */}
                {text && card.named && (
                  <FindOnLinkedIn
                    find={{ name: card.label, company: i && !i.c.hidden ? i.c.name : null, note: text.body, profile: card.linkedin.k === "value" || card.linkedin.k === "yours" ? card.linkedin.v : null }}
                    first={first}
                    btn="m-btn m-btn-secondary m-btn-sm"
                    onUsed={() => used("Note copied.")}
                  />
                )}
              </>
            ) : null}
          </>
        )}
        {note && text && !live && (
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => void copyNote()}>
            <Ic n="copy" />
            Copy note
          </button>
        )}
        {card.acts.pipeline &&
          (inPipe || client ? (
            <span className="m-btn m-btn-done m-btn-sm">
              <Ic n="check" />
              {inPipe ? dealWord(i ? dealOf(pipe?.entries, i.c.id) : null) : YOUR_CLIENT}
            </span>
          ) : (
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void addPipe()}>
              <Ic n="plus" />
              {CO_ACT_WORDS.pipeline}
            </button>
          ))}
        {card.acts.openCo && i && c.record?.info.c.id !== i.c.id && (
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => (onClose(), c.openCompany(i.c.id))}>
            {i.c.hidden ? "See the company" : "Open the company"}
            <Ic n="arrow" />
          </button>
        )}
        {p && r.onDetails && (
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" data-person-details onClick={() => (onClose(), r.onDetails!())}>
            Fix or report a detail
          </button>
        )}
      </div>
      )}
      <p className="m-small pc-note">{card.co?.locked ? "This company is locked: its people open with it. Nothing is spent until you say yes." : `${onlyYou("how you know someone")} Merlin never sends anything for you.`}</p>
    </PopCard>
  );
}

/** Clay as the contact states read it, and whether the company's website (which Clay needs) is on file. */
function contactCtx(clay: ReturnType<typeof useClay>, i: CoInfo | null, p: PersonRec | null, card?: Card) {
  // Someone the member knows with no record on Merlin: the find-email button looks them up by their own key (kind "k").
  const contactId = !p && card?.known?.company ? clayContactId(card.known.key) : null;
  return {
    clay: clay.status ? { on: !!clay.status.on, connected: !!clay.status.connected, broken: !!clay.status.broken } : null,
    site: i ? !!shown(i.c.cells.website) : undefined,
    contactId,
  };
}
/** The contact state of one field, with what the member's own Clay found for them (their record, or their own contact). */
function stateOf(card: Card, field: "email" | "phone", clay: ReturnType<typeof useClay>, i: CoInfo | null, p: PersonRec | null): ContactState {
  const ctx = contactCtx(clay, i, p, card);
  const clayValue = p ? clayValueOf(clay.mine, "p", p.id, field) : ctx.contactId ? clayValueOf(clay.mine, "k", ctx.contactId, field) : null;
  return contactState(card, field, { ...ctx, clayValue });
}

/** What the page keeps once the note went (the member said so, or Gmail sent it), and takes back with Undo. */
export interface Went {
  yes: () => void;
  no: () => void;
}
/**
 * The drafted note (MoveNote's NoteSheet): in the member's voice, opened in their mail or copied; nothing is sent without their tap.
 * `facts`: the note's facts as the page has them (a note to whoever decides, with nobody named yet). `to` null: nobody named.
 */
export function DraftSheet({ draft, to, hideWarmth, onClose, onAgent, facts, intro = false, onMaybe, went }: { went?: Went; /** The note was copied or opened in their mail, not sent: the page asks "Did you send it?", with the act a yes saves (Home). */ onMaybe?: (act: SentAct) => void; draft: { m: Move; row: RadarRow }; to: { name: string; role: string | null } | null; hideWarmth: boolean; onClose: () => void; onAgent: () => void; facts?: NoteFacts | null; /** An ask for an introduction (the relationship map, Ask for an intro): the pipeline logs it as one. */ intro?: boolean }) {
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
      sendAs={{ effect: { type: "pipeline.sent", companyId: draft.m.id, from: "network", intro, channel: "email", ...who }, kind: "network", onGmailSent: () => (void loadPipeline(true), went?.yes()) }}
      asks={!!onMaybe}
      onUsed={onMaybe ? () => onMaybe({ type: "pipeline.sent", companyId: draft.m.id, from: "network", intro, ...who }) : undefined}
      // Mark as sent: the deal to Sent (made there when there is none), the touch logged, "Moved to Sent." with Undo.
      onSent={(ch, help) => (ch === "merlin" ? undefined : void markAsSent(toast, { type: "pipeline.sent", companyId: draft.m.id, from: "network", intro: intro || !!help, ...who }, went?.no).then((ok) => ok && went?.yes()), onClose())}
      onClaude={onAgent}
    />
  );
}

/** Draft a note, straight from a list row: to the person the row names (someone the member knows, else who decides there). */
export function DraftBtn({ r, className = "", children, open: shown, onClose }: { r: PersonRef | null; className?: string; children?: ReactNode; open?: boolean; onClose?: () => void }) {
  const c = useApp();
  const empty: PersonRef = { companyId: null };
  const { i, p, k } = useResolved(r ?? empty);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r?.label, named: r?.named, sub: r?.sub }), [c.me, i, p, k, r?.label, r?.named, r?.sub]);
  const own = useRecipientEmail({ companyId: i?.c.id ?? null, name: card.named ? card.label : null, personId: p?.id ?? null });
  const n = r ? noteOf(c.me, card, i, p, k, own?.email ?? null) : null;
  const [open, setOpen] = useState(false);
  // Opened from a row's three-dot menu: no button of its own, only the note.
  if (onClose) return shown && n ? <DraftSheet draft={n} to={{ name: card.label, role: card.title }} hideWarmth={!relOfWarmth(k?.warmth)} onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} /> : null;
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!n}
        aria-label={n ? `Write to ${card.label}` : "Write a note"}
        title={n ? `A note to ${card.label} in your voice. Nothing goes out until you send it.` : "Nobody named here yet to write to. Open the company to see who decides."}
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
export function PersonDraftSheet({ r, by, onClose, onNone, onMaybe, went }: { went?: Went; r: PersonRef; /** Who introduced the member to them: the note opens with it. */ by?: string | null; onClose: () => void; onNone: () => void; onMaybe?: (act: SentAct) => void }) {
  const c = useApp();
  const { i, p, k } = useResolved(r);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub }), [c.me, i, p, k, r.label, r.named, r.sub]);
  const own = useRecipientEmail({ companyId: i?.c.id ?? null, name: card.named ? card.label : null, personId: p?.id ?? null });
  const n = noteOf(c.me, card, i, p, k, own?.email ?? null);
  if (n && by) n.m.noteBy = by;
  const none = !n;
  useEffect(() => {
    if (none) onNone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
  if (!n) return null;
  return <DraftSheet draft={n} to={{ name: card.label, role: card.title }} hideWarmth={!relOfWarmth(k?.warmth)} onMaybe={onMaybe} went={went} onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
}

/** What "Yes, I sent it" saves. */
export type SentAct = Parameters<typeof pipelineAct>[0];

/**
 * One contact field as one explicit state with its one action (personModel.ts contactState): "You have their email"
 * (the value), "Merlin has their email" (the price, the record's own unlock), "Not on Merlin yet" (Enrich with Clay,
 * Connect Clay in Settings, why Clay can't be used, or Add the company's website), "Phone not on file".
 */
export function ContactBlock({ s, card, p, i, first, onOpenName, compact = false, use = null, addIn = null }: { s: ContactState; card: Card; p: PersonRec | null; i: CoInfo | null; first: string | null; onOpenName: () => void; compact?: boolean; /** "Use it" for an email from the member's own contacts: the drafted note, To filled. */ use?: ReactNode; /** Someone with no record: who Add them adds (the Clay box's one tap adds their name and the email). */ addIn?: AddThemIn | null }) {
  const ui = useUi();
  const addThem = useAddThem();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const label = s.field === "email" ? "Email" : "Phone";
  const fact = p ? { entity: "contact" as const, id: p.id, field: s.field } : null;
  const co = card.co && !card.co.locked ? card.co : null;
  const coEdit = (field: string) => (el: HTMLElement) => co && ui.edit(el, { entity: "company", id: co.id, field });
  const coEarn = (field: string) => (co ? earnOf(ui.me, { entity: "company", field, companyId: co.id, own: co.own }) : null);
  const v = card[s.field];
  let act: ReactNode = null;
  if (s.k === "have" && s.src === "clay") {
    // What the member's own Clay found: private to them until this tap, then a typed fact like any other (owner decision
    // 2026-12-05). Their record's empty slot: one tap fills it. No record yet: one tap adds their name and this email.
    const quick = !p && addIn && s.field === "email" ? addThem.quick(addIn) : null;
    act =
      fact && co && s.add !== false && s.add !== undefined ? (
        <ClayAdd fact={{ entity: "contact", id: fact.id, field: s.field }} value={s.v} at={{ companyId: co.id, own: co.own }} who={first} />
      ) : quick ? (
        <button
          type="button"
          className="add cy-add"
          data-clay-add="person"
          {...earnMark(quick.label.amt, quick.label.words)}
          disabled={busy}
          aria-busy={busy}
          title="Adds their name and this email to Merlin, for other members to open."
          onClick={async () => {
            setBusy(true);
            let ok = true;
            for (const a of quick.actions) ok = ok && (await ui.act(a, { quiet: true })).ok;
            setBusy(false);
            if (ok) toast(addedWords(quick.credits, quick.later));
          }}
        >
          {busy ? "Adding" : `+ ${quick.label.words}`}
          {!busy && <Plus n={quick.label.amt?.credits} />}
        </button>
      ) : null;
  } else if (s.k === "have" && s.src === "yours") {
    // In the member's own contacts (Google, or their own file): Use it (a phone calls; an email drafts the note to it), and
    // Add it to Merlin for a credit, only on that tap and under a typed fact's rules (the server's daily cap, California).
    const parts: ReactNode[] = [];
    if (s.field === "phone")
      parts.push(
        // A phone calls: "Call Melissa", never "Use it" with a chat mark (button audit #33).
        <a key="use" className="m-btn m-btn-secondary m-btn-sm" href={`tel:${s.v.replace(/[^\d+]/g, "")}`} data-use-it>
          Call {first ?? "them"}
        </a>,
      );
    else if (use) parts.push(<span key="use">{use}</span>);
    if (s.add !== false && s.add !== undefined && fact) parts.push(<AddToMerlin key="add" fact={fact} value={s.v} earn={s.add} first={first} field={s.field} />);
    act = parts.length ? <>{parts}</> : null;
  } else if (s.k === "have" && v.k === "value" && v.confirm && fact)
    act = (
      <button
        type="button"
        className={v.confirm === "free" ? "m-link pc-confirm" : `m-give${v.confirm === "later" ? " later" : ""}`}
        {...(v.confirm === "free" ? {} : earnMark(earnAmt(v.confirm === "later" ? "later" : "credit"), "Confirm it"))}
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
            Confirm it
          </>
        )}
      </button>
    );
  else if (s.k === "unlock" && s.via === "self" && fact)
    act = (
      <>
        {s.prove ? <ProveIt id={fact.id} field={s.field} earns={s.prove === "credit"} /> : null}
        {/* One button for a locked email or phone everywhere (owner, Dec 23, 2026): its "3 credits" pill, then "Unlock". */}
        <ContactUnlock id={fact.id} field={s.field} who={first} />
        {/* The other way to their email, with the member's own Clay connected (owner, Dec 18, 2026): on their Clay credits, private to them until they add it. */}
        {s.clay ? <ClayEnrich kind={s.clay.kind} id={s.clay.id} first={first} never={null} onSite={coEdit("website")} /> : null}
      </>
    );
  else if (s.k === "unlock" && s.via === "name" && !card.nameLock)
    act = (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onOpenName}>
        <Ic n="lock" />
        Open name and title · <span {...spendMark(s.price ?? 1)}>{creditsWord(s.price ?? 1)}</span>
      </button>
    );
  // A locked company's email or phone: no action of its own. The head says "Opens with the company" with the lock, and
  // nothing else (owner 2026-12-08: never "Merlin has their email" beside it). The company's own Unlock button at the
  // top is the one way to open it.
  else if (s.k === "missing") {
    const parts: ReactNode[] = [];
    // The find-email button, always there for someone Merlin can look up: it runs with Clay connected, says how to connect
    // Clay when it isn't (a short sheet), and shows switched off, with why, for someone never sent to Clay.
    if ((s.clay === "ready" || s.clay === "connect" || s.clay === "never") && s.target) parts.push(<ClayEnrich key="clay" kind={s.target.kind} id={s.target.id} first={first} never={s.never} onSite={coEdit("website")} />);
    if (s.clay === "no_site" && co) parts.push(<CoAdd key="site" label="Add the company's website" earn={coEarn("website")} onEdit={coEdit("website")} />);
    if (s.clay === "never" && s.never === "no_hq" && co) parts.push(<CoAdd key="hq" label="Add the company's HQ" earn={coEarn("hq")} onEdit={coEdit("hq")} />);
    if (s.earn !== false && fact)
      parts.push(
        <button key="add" type="button" className="add" {...earnMark(earnAmt(s.earn, s.field, ui.me), `Add ${first ? `${first}'s` : "their"} ${label.toLowerCase()}`)} onClick={(e) => ui.edit(e.currentTarget, fact)}>
          + Add it
          <Plus n={earnAmt(s.earn, s.field, ui.me)?.credits} />
        </button>,
      );
    act = parts.length ? <>{parts}</> : null;
  }
  return (
    <div className={`pc-st${compact ? " sm" : ""}`} data-state={s.k} data-field={s.field} {...(s.k === "missing" ? { "data-clay": s.clay } : s.k === "unlock" ? { "data-via": s.via } : {})}>
      <span className="pc-st-h">
        <span className="pc-st-l">{label}</span>
        {s.k === "unlock" && s.via === "company" ? (
          <b className="pc-st-note" data-opens-with>
            <Ic n="lock" />
            {contactHead(s)}
          </b>
        ) : (
          <b>{contactHead(s)}</b>
        )}
      </span>
      {s.k === "have" && (
        <span className="pc-st-v">
          <span className="pc-v">{s.v}</span>
          {s.src === "clay" && <ClaySource />}
          {s.src === "record" && compact && <small className="pc-onm">On Merlin</small>}
        </span>
      )}
      {!compact && !(s.k === "have" && s.src === "clay") && contactSub(s, first) && <small>{contactSub(s, first)}</small>}
      {act && <span className="pc-st-a">{act}</span>}
    </div>
  );
}

/**
 * "Have their email?" (owner rule, Dec 16, 2026): the member types the email or phone they have for someone whose own is
 * locked. A match earns like a confirmation and it shows; a miss earns nothing and says nothing about Merlin's
 * (perform "proveContact"). Never offered once the value shows: an email you can see is never confirmed.
 */
function ProveIt({ id, field, earns }: { id: string; field: "email" | "phone"; earns: boolean }) {
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button type="button" className="add" data-prove={field} {...(earns ? earnMark(earnAmt("credit"), "Add it") : {})} onClick={() => setOpen(true)}>
        + Add it
        <Plus n={earns ? earnAmt("credit")?.credits : 0} />
      </button>
    );
  return (
    <form
      className="pc-prove"
      data-prove-form={field}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !v.trim()) return;
        setBusy(true);
        const r = await ui.act({ type: "proveContact", id, field, value: v });
        setBusy(false);
        if (r.ok) (setV(""), setOpen(false));
      }}
    >
      <label className="pc-prove-l" htmlFor={`prove-${id}-${field}`}>
        {field === "email" ? "Their email" : "Their phone"}
      </label>
      <input
        id={`prove-${id}-${field}`}
        className="pc-prove-i"
        type={field === "email" ? "email" : "tel"}
        inputMode={field === "email" ? "email" : "tel"}
        autoComplete="off"
        placeholder={field === "email" ? "name@company.com" : "(555) 010-2030"}
        value={v}
        onChange={(e) => setV(e.target.value)}
        autoFocus
      />
      <button type="submit" className="m-btn m-btn-primary m-btn-sm" disabled={busy || !v.trim()} aria-busy={busy}>
        Check it
      </button>
    </form>
  );
}

/** "Add the company's website" or HQ, for a credit where it earns: the fact editor opens in place. */
function CoAdd({ label, earn, onEdit }: { label: string; earn: ReturnType<typeof earnOf>; onEdit: (el: HTMLElement) => void }) {
  return (
    <button type="button" className="add" {...earnMark(earnAmt(earn), label)} onClick={(e) => onEdit(e.currentTarget)}>
      + {label}
      <Plus n={earnAmt(earn)?.credits} />
    </button>
  );
}

/** The find-email button for one person's work email: the button, its progress, and Clay's answer in words. */
function ClayEnrich({ kind, id, first, never, onSite }: { kind: ClayKind; id: string; first: string | null; never: ClayNever | null; onSite: (el: HTMLElement) => void }) {
  const f = useClayFind(kind, id, "email", first ?? undefined);
  return (
    <span className="pc-clay" data-clay-find>
      <ClayButton f={f} kind={kind} id={id} field="email" who={first} never={never} label={ENRICH_EMAIL} />
      {f.line}
      {f.code === "no_site" && (
        <button type="button" className="add" onClick={(e) => onSite(e.currentTarget)}>
          + Add the company&apos;s website
        </button>
      )}
    </span>
  );
}

/** "Email Melissa": the note drafted to the address from the member's own contacts (button audit #33: once "Use it"). */
export function UseIt({ onClick, who }: { onClick: () => void; who?: string | null }) {
  return (
    <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-use-it onClick={onClick} title="Opens your note to this address. Nothing goes out until you send it.">
      <Ic n="send" />
      Email {who || "them"}
    </button>
  );
}

/**
 * "Add it to Merlin" (+1 credit): the address or phone from the member's own contacts goes into the record's empty slot,
 * as if they typed it (perform "fill": the day's cap, California and every other rule a typed fact has). Only on this tap.
 */
export function AddToMerlin({ fact, value, earn, first, field }: { fact: { entity: "contact"; id: string; field: string }; value: string; earn: Earn | null; first: string | null; field: "email" | "phone" }) {
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  const what = field === "email" ? "email" : "phone";
  return (
    <button
      type="button"
      className="add"
      data-add-to-merlin={field}
      {...earnMark(earnAmt(earn, field, ui.me), `Add ${first ? `${first}'s` : "their"} ${what} to Merlin`)}
      disabled={busy}
      aria-busy={busy}
      title="Shares it on Merlin, for other members to open."
      onClick={async () => {
        setBusy(true);
        await ui.act({ type: "fill", ...fact, value });
        setBusy(false);
      }}
    >
      + Add it to Merlin
      <Plus n={earnAmt(earn, field, ui.me)?.credits} />
    </button>
  );
}

/** One contact line (their LinkedIn on the person view): the value, the price to open it, or Add it for a credit. */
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
        {v.k === "yours" && <small>{v.src === "google" ? "In your Google contacts" : "From your own contacts"}</small>}
        {v.k === "value" && verifiedWords(v.vat) && <small className="pc-vat">{verifiedWords(v.vat)}</small>}
        {v.k === "value" && v.confirm && fact && (
          <button
            type="button"
            className={v.confirm === "free" ? "m-link pc-confirm" : `m-give${v.confirm === "later" ? " later" : ""}`}
            {...(v.confirm === "free" ? {} : earnMark(earnAmt(v.confirm === "later" ? "later" : "credit"), "Confirm it"))}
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
                Confirm it
              </>
            )}
          </button>
        )}
      </>
    );
  else if (v.k === "locked")
    body = fact && field !== "linkedin" ? (
      <ContactUnlock id={fact.id} field={field} who={who} />
    ) : (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => fact && void ui.unlock(fact)} title="Merlin asks before it spends, and you can undo it.">
        <Ic n="lock" />
        Open · <span {...spendMark(v.price)}>{creditsWord(v.price)}</span>
      </button>
    );
  else if (v.k === "after") body = <small>{v.what === "name" ? "Opens after their name" : "Opens with the company"}</small>;
  else if (v.k === "add")
    body = (
      <button ref={addRef} type="button" className="add" {...earnMark(earnAmt(v.earn, field, ui.me), `Add ${who ? `${who}'s` : "their"} ${label.toLowerCase()}`)} onClick={() => fact && addRef.current && ui.edit(addRef.current, fact)}>
        + Add it
        <Plus n={earnAmt(v.earn, field, ui.me)?.credits} />
      </button>
    );
  else body = <small>Not on file</small>;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {clayFor && p ? (
          <ClayFill kind="p" id={p.id} field={clayFor} label={label} who={who} cell={p.cells[clayFor]} note={field === "email" || !card.clay.email} at={card.co && !card.co.locked ? { companyId: card.co.id, own: card.co.own } : null}>
            {body}
          </ClayFill>
        ) : (
          body
        )}
      </dd>
    </div>
  );
}

/** Their email as one state (personModel.ts contactState), for a row that has room for one button only. */
export function useEmailState(r: PersonRef): { s: ContactState; card: Card; p: PersonRec | null; openName: () => void } {
  const c = useApp();
  const ui = useUi();
  const clay = useClay();
  const { i, p, k } = useResolved(r);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub, clay: clay.status ? { on: !!clay.status.on } : null }), [c.me, i, p, k, r.label, r.named, r.sub, clay.status]);
  return {
    s: stateOf(card, "email", clay, i, p),
    card,
    p,
    openName: () => {
      if (p) void ui.unlock({ entity: "contact", id: p.id, field: (["name", "title"] as const).find((f) => p.cells[f]?.s === "locked") ?? "name" });
    },
  };
}

/** A person's email and phone as lines of their own (the company page's people, No warm path's first step): the same three states and actions as the person view. */
export function PersonContacts({ r, profile = false, compact = false }: { r: PersonRef; /** Their public profile too (the company page's people). */ profile?: boolean; /** The head and action only, no explaining line (a list row). */ compact?: boolean }) {
  const c = useApp();
  const clay = useClay();
  const { i, p, k } = useResolved(r);
  const card = useMemo(() => cardOf({ me: c.me, co: i ? cardCo(i) : null, p, known: k, label: r.label, named: r.named, sub: r.sub, clay: clay.status ? { on: !!clay.status.on } : null }), [c.me, i, p, k, r.label, r.named, r.sub, clay.status]);
  const first = card.named ? card.label.split(/\s+/)[0] : null;
  const emailS = stateOf(card, "email", clay, i, p);
  const phoneS = stateOf(card, "phone", clay, i, p);
  const ui = useUi();
  const openName = () => {
    if (!p) return;
    const lead = (["name", "title"] as const).find((f) => p.cells[f]?.s === "locked") ?? "name";
    void ui.unlock({ entity: "contact", id: p.id, field: lead });
  };
  return (
    <div className="pc-inline pc-sts">
      <ContactBlock
        s={emailS}
        card={card}
        p={p}
        i={i}
        first={first}
        onOpenName={openName}
        compact={compact}
        addIn={!p && card.addThem !== false ? addInOf(card, r, k) : null}
        use={
          card.named && i && !i.c.hidden ? (
            <DraftBtn r={r} className="m-btn m-btn-secondary m-btn-sm">
              <Ic n="send" />
              Email {first || "them"}
            </DraftBtn>
          ) : null
        }
      />
      {/* Someone with no record on Merlin: no phone line with nothing to do on it. */}
      {(p || phoneS.k !== "missing") && <ContactBlock s={phoneS} card={card} p={p} i={i} first={first} onOpenName={openName} compact={compact} />}
      {profile && (card.linkedin.k === "value" || card.linkedin.k === "yours" || card.linkedin.k === "locked") && (
        <dl className="pc-dl pc-li">
          <ContactRow label="LinkedIn" field="linkedin" v={card.linkedin} card={card} p={p} who={first} />
        </dl>
      )}
    </div>
  );
}

/** Give-to-get chips on a list row: "Add Owen's email" (+1 credit) opens the fact editor in place; "Confirm revenue" (+1 credit) confirms the value shown. At most two. */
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
  const { me } = useUi();
  const what = g.kind === "confirm" ? "Confirming" : "Adding";
  const amt = earnAmt(g.earn, g.kind === "add" ? g.t.field : undefined, me);
  return (
    <button
      ref={ref}
      type="button"
      className={`m-give sm${g.earn === "later" ? " later" : ""}`}
      {...earnMark(amt, `${g.label}${g.kind === "confirm" && g.v ? `: ${g.v}` : ""}`)}
      disabled={done}
      title={`${g.kind === "confirm" && g.v ? `Is it right? ${g.v}. ` : ""}${g.earn === "later" ? `${what} this earns a credit once your seat here is checked.` : `${what} this earns ${creditsWord(amt?.credits ?? 1)}.`}`}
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
      {g.label}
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
