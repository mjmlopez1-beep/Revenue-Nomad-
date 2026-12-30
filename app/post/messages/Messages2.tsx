"use client";

/**
 * Messages in the new look: the conversations, the one that is open, and a panel about the other person that opens when it
 * is asked for (List.tsx, Thread.tsx, Details.tsx; a first note in Fresh.tsx). Cmd or Ctrl and K finds a person first.
 *
 * Every rule of Messages holds: one conversation per fractional and seat, Open and send with one question before any
 * credit, closed conversations and "not taking intros", block, report, unread counts that follow at once in the rail and
 * the bell (data.ts tellUnread). Neither member's email or phone is ever on screen. The typing box (Composer.tsx) drafts
 * with Merlin in the member's voice; notes on their way are never lost and never sent twice (outbox.ts).
 *
 * Phones: the list, then a conversation or a new message fills the screen.
 */
import { firstOrFormer, formerLine } from "@/lib/formerName";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePlace } from "../../ui/place";
import type { ConversationRec, FractionalRec, FractionalsView } from "@/lib/tableTypes";
import type { PeerRec } from "@/lib/peersCore";
import { clientKinds, seatWords } from "@/lib/partners";
import { seatGoing, seatUndated } from "@/lib/seatNow";
import { draftMessage, type DraftFacts, type DraftReason } from "@/lib/messagesDraft";
import { HIDDEN_COMPANY } from "@/lib/tableFields";
import { useToast, val } from "../../ui/shared";
import { trySave } from "../../ui/tryAgain";
import { askSpend, needsSpendConfirm, spendWhat, tellCapped, useLayer, useUi } from "../ui";
import { companyOpensNow } from "../price";
import type { FactRef } from "../model";
import { useApp } from "../shell/pages";
import { usePeers } from "../peersStore";
import { Ic } from "../ui3/icons";
import { usePipeline, pipelineAct } from "../pipelineStore";
import { PassSheet } from "../PeerSheets";
import { openFractionalFor } from "../fractionalsModel";
import { OPEN_EVENT, SEAT_LOCKED_FIRST, readM, readSpot, rememberOne, send, tellUnread, tookOpen, loadOlder, unlockSendCost, unlockSendPrice, useConversations, warmThread, type ActAnswer, type Spot } from "./data";
import { useMessageAi } from "./ai";
import { Composer } from "./Composer";
import { Details, DetailsLayer, type About } from "./Details";
import { FirstNote, NewThread, type Pick, type Reason, type SeatFacts } from "./Fresh";
import { List, Switcher, type Person } from "./List";
import { Thread } from "./Thread";
import { newCid, onLanded, sendNote, useOutbox, type Note } from "./outbox";
import { setDraft, useDrafts } from "./drafts";
import { FILTERS, companyWords, hasLeft, inFilter, introsByConversation, kindOf, leadsByConversation, noneHead, pickState, scopeWords, type FilterKey, type Kind, type ThreadCtx } from "./model";
import { Find2, List2 } from "./m2/List2";
import { PersonPanel, PodPanel } from "./m2/Panels";
import { Replies } from "./m2/Replies";
import { Share } from "./m2/Share";
import "../messages.css";
import "./messages2.css";
import "./m2/m2.css";

/* ---------- what the page reads ---------- */

/** The Fractionals directory (free on every plan), for a fractional's card and the seats to write about. */
let dirCache: Promise<FractionalRec[] | null> | null = null;
function useDirectory(): FractionalRec[] | null {
  const [d, setD] = useState<FractionalRec[] | null>(null);
  useEffect(() => {
    let live = true;
    dirCache ??= fetch("/api/table?fractionals=1", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<FractionalsView>) : null))
      .then((j) => j?.records ?? null)
      .catch(() => null);
    void dirCache.then((r) => {
      if (!r) dirCache = null;
      if (live) setD(r ?? []);
    });
    return () => {
      live = false;
    };
  }, []);
  return d;
}

const firstOf = (n: string) => firstOrFormer(n, n);
/** "Software companies" reads "software companies" mid-sentence; "US", "SaaS" and "B2B" stay as they are. */
// An ordinary first word is lowered ("Software companies" reads "Serves software companies"); a name written in its own
// capitals keeps them ("SaaS" never reads "saaS", UX-12).
const midSentence = (s: string) => (/^[A-Z][a-z]+(?![A-Za-z])/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** From this wide the panel of the new Messages stands beside the conversation (m2.css); narrower, it lies over it when asked for. */
const SIDE_FROM = 1400;

/* ---------- the page ---------- */

type Mode = "thread" | "compose";
const NO_NOTES: Note[] = [];
/** The panel about the other person: open on a very wide screen until the member closes it. */
let detailsOpen: boolean | null = null;
/** The new Messages: the panel at the right, open on a wide screen until the member closes it. */
let sideOpen: boolean | null = null;
/** The conversation open last, open again when the member comes back. */
let lastOpen: string | null = null;

/** The look of Dec 28, 2026 (RN_COMM3): the page's own head stands over the card, with who is waiting and New message. Not on a phone's open conversation. */
export type MessagesHead = (x: { all: ConversationRec[] | null; onNew: () => void }) => ReactNode;

export function Messages2({ head }: { head?: MessagesHead } = {}) {
  const app = useApp();
  const ui = useUi();
  const toast = useToast();
  const { me, phone } = app;
  const v2 = !!me.msg2;
  const { list, failed, load, put } = useConversations();
  const { view: pipe } = usePipeline();
  const { view: peers } = usePeers();
  const dir = useDirectory();
  const [ai, setAi] = useMessageAi();
  const drafts = useDrafts(me.id);
  const [asked] = useState(() => readM());
  const [sel, setSel] = usePlace<string | null>("msg.open", asked ?? lastOpen);
  useEffect(() => tookOpen(), []);
  const [mode, setMode] = useState<Mode>("thread");
  const [filter, setFilter] = usePlace<FilterKey>("msg.filter", "all");
  // Read while "Unread" was on: it stays in the list until the member looks at another filter.
  const [readNow, setReadNow] = useState<ReadonlySet<string>>(new Set());
  const [finding, setFinding] = useState(false);
  const [details, setDetails] = useState(() => !phone && !v2 && (detailsOpen ?? window.innerWidth >= 1720));
  const [side, setSide] = useState(() => !phone && (sideOpen ?? window.innerWidth >= SIDE_FROM));
  const [sharing, setSharing] = useState(false);
  /** The new Messages: the message to open at (found in Find, or named in the bell), and the one whose replies are open. */
  const [firstSpot] = useState(() => (asked && v2 ? readSpot() : null));
  const [spot, setSpot] = useState<{ conv: string; id: string } | null>(() => (firstSpot && !firstSpot.re ? { conv: asked!, id: firstSpot.id } : null));
  const [re, setRe] = useState<({ conv: string } & Spot) | null>(() => (firstSpot?.re ? { conv: asked!, ...firstSpot } : null));
  /** Find opened by New message: who to write to, and no companies. */
  const [writing, setWriting] = useState(false);
  const [passing, setPassing] = useState<string | null>(null);
  const [reason, setReason] = useState<Reason | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  // Phones: the list, or one conversation or a new message on top of it.
  const [phoneOpen, setPhoneOpen] = usePlace<boolean>("msg.phone", !!asked);

  const leadMap = useMemo(() => leadsByConversation([...(peers?.inbox ?? []), ...(peers?.sent ?? [])]), [peers?.inbox, peers?.sent]);
  const introMap = useMemo(() => introsByConversation(pipe?.intros), [pipe?.intros]);
  const tctx: ThreadCtx = useMemo(() => ({ intros: introMap, leads: leadMap, drafts: new Set(Object.keys(drafts).filter((k) => k !== "new" && drafts[k].text.trim())), pods: v2 }), [introMap, leadMap, drafts, v2]);
  const all = useMemo(() => list ?? [], [list]);
  const first = !!list && !list.length;
  const shown = useMemo(() => all.filter((c) => inFilter(filter, c, tctx) || (filter === "unread" && readNow.has(c.id))), [all, filter, tctx, readNow]);
  const cur = all.find((c) => c.id === sel) ?? null;
  const m: Mode = mode;
  // A wide screen opens the newest conversation.
  useEffect(() => {
    if (!phone && list?.length && !sel && m === "thread") setSel(list[0].id);
  }, [phone, list, sel, m]);
  // Gone from the list (a conversation Merlin no longer shows): the newest one instead.
  useEffect(() => {
    if (sel && list && !cur) setSel(null);
  }, [sel, list, cur]);
  useEffect(() => {
    lastOpen = sel;
  }, [sel]);
  /*
   * The conversation picked earlier but left out by the filter: it is not drawn, and no reply can be written, until the
   * member picks a conversation or shows all. The pick is kept, so Show all brings it back.
   */
  const outside = m === "thread" && !!cur && pickState(cur.id, shown.map((c) => c.id)) === "outside";
  const open = m === "thread" && !outside ? cur : null;
  useEffect(() => {
    if (open) warmThread(open.id);
  }, [open?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const filterLabel = FILTERS.find((f) => f.key === filter)?.label ?? "All";
  const pickFilter = useCallback((f: FilterKey) => {
    setFilter(f);
    setReadNow(new Set());
  }, []);
  const showAll = () => {
    pickFilter("all");
    // Focus goes back to the conversation that was picked (or the first one), not to the page.
    setTimeout(() => (document.querySelector<HTMLElement>(".ms2-list .ms2-row[aria-current='true']") ?? document.querySelector<HTMLElement>(".ms2-list .ms2-row") ?? document.querySelector<HTMLElement>(".ms2-filter"))?.focus({ preventScroll: true }), 30);
  };

  // A conversation on the screen marks what is unread in it read, and the rail and the bell follow.
  const reading = useRef(new Set<string>());
  const onRead = useCallback(
    (c: ConversationRec) => {
      const key = `${c.id}:${c.messages.at(-1)?.id}`;
      if (reading.current.has(key)) return;
      reading.current.add(key);
      setReadNow((s) => (s.has(c.id) ? s : new Set(s).add(c.id)));
      void send({ type: "message.read", conversationId: c.id }).then((r) => {
        if (r.error) reading.current.delete(key);
        if (r.conversation) put(r.conversation);
        if (typeof r.unread === "number") tellUnread(r.unread);
      });
    },
    [put],
  );

  /* ----- who to write to ----- */
  const recByMember = useMemo(() => new Map((dir ?? []).filter((r) => r.memberId && !r.locked).map((r) => [r.memberId!, r])), [dir]);
  const picks: Pick[] = useMemo(() => {
    const out: Pick[] = [];
    const seen = new Set<string>();
    const seatOf = (memberId: string) => {
      const r = recByMember.get(memberId);
      // Only a seat at a company the member can see: a seat at a locked company carries no company.
      const linked = (r?.seats ?? []).flatMap((x) => (x.id && x.co ? [{ engagementId: x.id, companyId: x.co }] : []));
      return linked.find((x) => app.byId.has(x.companyId)) ?? linked[0] ?? null;
    };
    const add = (p: PeerRec) => {
      const id = p.memberId ?? (p.onMerlin ? p.id : null);
      if (!id || seen.has(id) || !p.onMerlin) return;
      seen.add(id);
      out.push({ memberId: id, name: p.name, first: p.first, title: p.title, fn: p.fn, why: p.known?.why ?? p.why ?? (p.both.length ? `You both know ${p.both.slice(0, 2).join(" and ")}.` : "A fractional on Merlin."), seat: seatOf(id) });
    };
    for (const p of [...(peers?.serve ?? []), ...(peers?.know ?? [])]) add(p);
    // Fewer than three new people to write to: the directory's fractionals, those whose clients look like the member's first.
    const talked = new Set(all.map((c) => c.with.id).filter(Boolean));
    const fresh = () => out.filter((p) => !talked.has(p.memberId)).length;
    const fromDir = [...(dir ?? [])].sort((a, b) => Number(!!b.fits) - Number(!!a.fits));
    if (fresh() < 3)
      for (const r of fromDir) {
        if (fresh() >= 3) break;
        if (!r.onMerlin || !r.memberId || r.you || r.locked || seen.has(r.memberId) || !r.name) continue;
        // Put forward only with a reason on file: their clients, or a function the member doesn't cover.
        const other = r.fn && me.function && r.fn !== me.function ? `Covers ${r.fn}. You cover ${me.function}.` : null;
        if (!r.fits && !r.clients?.line && !other) continue;
        seen.add(r.memberId);
        out.push({ memberId: r.memberId, name: r.name, pic: r.pic, first: r.first ?? firstOf(r.name), title: r.title ?? "", fn: r.fn, why: r.fits ? `Serves ${r.clients?.line ? midSentence(r.clients.line).replace(/\.$/, "") : "your kind of company"}.` : r.clients?.line ?? other ?? "", seat: seatOf(r.memberId) });
      }
    // Someone new first: a fractional the member already talks to opens that conversation instead.
    return out.sort((a, b) => Number(talked.has(a.memberId)) - Number(talked.has(b.memberId))).slice(0, 5);
  }, [peers?.serve, peers?.know, dir, recByMember, app.byId, all]);
  const threadWith = (memberId: string) => all.find((c) => c.with.id === memberId) ?? null;
  /** Everyone on Merlin the member can write to: the people they know, then the directory. */
  const people: Person[] | null = useMemo(() => {
    if (!dir) return null;
    const out = new Map<string, Person>();
    for (const p of [...(peers?.serve ?? []), ...(peers?.know ?? [])]) if (p.onMerlin && !p.muted) out.set(p.memberId ?? p.id, { id: p.memberId ?? p.id, name: p.name, title: p.title });
    for (const r of dir) if (r.onMerlin && r.memberId && !r.you && !r.locked && r.name) out.set(r.memberId, { id: r.memberId, name: r.name, title: r.title ?? "", pic: r.pic });
    return [...out.values()];
  }, [dir, peers?.serve, peers?.know]);
  /** Someone found who is not among the suggestions. */
  const pickOf = (memberId: string): Pick | null => {
    const had = picks.find((p) => p.memberId === memberId);
    if (had) return had;
    const who = people?.find((p) => p.id === memberId);
    if (!who) return null;
    const r = recByMember.get(memberId);
    const seat = r?.seats.find((x) => x.id && x.co && app.byId.has(x.co)) ?? r?.seats.find((x) => x.id && x.co);
    return { memberId, name: who.name, pic: who.pic, first: r?.first ?? firstOf(who.name), title: who.title, fn: r?.fn ?? null, why: r?.clients?.line ? `Serves ${midSentence(r.clients.line).replace(/\.$/, "")}.` : "A fractional on Merlin.", seat: seat ? { engagementId: seat.id!, companyId: seat.co! } : null };
  };
  const to = toId ? pickOf(toId) : null;

  /* ----- the draft facts ----- */
  const meFacts = { first: firstOf(me.name), name: me.name, title: me.title || null, clients: clientKinds(me.icp) };
  const seatInfo = (s: Pick["seat"]): SeatFacts | null => {
    if (!s) return null;
    const info = app.byId.get(s.companyId) ?? null;
    const e = info?.engs.find((x) => x.id === s.engagementId) ?? null;
    const role = e ? val(e.cells.role) : null;
    const fn = e ? val(e.cells.function) : null;
    return { info, named: !!info && !info.c.hidden, words: seatWords(role, fn), role: role ?? (fn ? `Fractional ${fn}` : null), fn, now: !!e && seatGoing(e), undated: !!e && seatUndated(e) };
  };
  const toSeat = seatInfo(to?.seat ?? null);
  const composeReason: DraftReason = reason === "intro" || reason === "q" ? (to?.seat ? reason : "peer") : reason === "lead" ? "lead" : "peer";
  const composeFacts = (r: DraftReason, p: Pick | null): DraftFacts => {
    const si = seatInfo(p?.seat ?? null);
    return { reason: r, to: p?.first ?? "", me: meFacts, seat: si?.words ?? null, company: si?.named ? si.info!.c.name : null, fn: si?.fn ?? null, now: !!si?.now, undated: !!si?.undated };
  };
  const voice = me.voice ?? null;
  /** A starter: Merlin's draft for that reason, in the box, for the member to change and send. */
  const startWith = (r: Reason) => {
    const rr: DraftReason = r === "lead" ? "lead" : to?.seat ? r : "peer";
    setReason(r);
    setDraft(me.id, "new", { text: draftMessage(composeFacts(rr, to), voice), merlin: "template", auto: true });
  };
  const writeTo = (memberId: string) => {
    const th = threadWith(memberId);
    if (th) return openThread(th.id);
    // A draft still as Merlin wrote it was for someone else; one the member typed stays.
    if (memberId !== toId && drafts["new"]?.auto) setDraft(me.id, "new", null);
    if (memberId !== toId) setReason(null);
    setToId(memberId);
    setMode("compose");
    setPassing(null);
    if (phone) setPhoneOpen(true);
  };
  const openThread = useCallback(
    (id: string, at?: Spot) => {
      setSpot(at && !at.re ? { conv: id, id: at.id } : null);
      setRe(at?.re ? { conv: id, ...at } : null);
      setSel(id);
      setMode("thread");
      setPassing(null);
      if (phone) setPhoneOpen(true);
    },
    [phone],
  );

  // "Renee mentioned you" tapped in the bell while Messages is on the screen.
  useEffect(() => {
    if (!v2) return;
    const on = () =>
      setTimeout(() => {
        const id = readM();
        const at = readSpot();
        tookOpen();
        if (id) pickFilter("all"), openThread(id, at ?? undefined);
      }, 0);
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, [v2, openThread, pickFilter]);

  /* ----- finding someone ----- */
  const passKey = useRef(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k" || passKey.current) return;
      e.preventDefault();
      setWriting(false);
      setFinding((x) => !x);
    };
    // Before the app's own Cmd and K, which leaves a handled key alone.
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);
  const searchAll = () =>
    setTimeout(() => {
      passKey.current = true;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
      passKey.current = false;
    }, 60);

  /* ----- sending ----- */
  const [needs, setNeeds] = useState<FactRef | null>(null);
  const toLocked = composeReason !== "peer" && composeReason !== "lead" && !!to?.seat && !!toSeat && !toSeat.named;
  const needNow: FactRef | null = needs ?? (toLocked && to?.seat ? { entity: "company", id: to.seat.companyId, field: "identity" } : null);
  useEffect(() => setNeeds(null), [toId, reason]);
  // Notes on their way (outbox.ts): each shows in its conversation until Merlin has it, and stays there, with why, if it did not go.
  const outbox = useOutbox(me.id);
  const notes = useMemo(() => {
    const landedIds = new Set(all.flatMap((c) => c.messages.flatMap((x) => (x.cid ? [x.cid] : []))));
    const left = outbox.filter((n) => !landedIds.has(n.cid));
    return left.length ? left : NO_NOTES;
  }, [outbox, all]);
  const openNotes = useMemo(() => {
    const mine = notes.filter((n) => n.conv === open?.id && !n.re);
    return mine.length ? mine : NO_NOTES;
  }, [notes, open?.id]);
  useEffect(
    () =>
      onLanded((r) => {
        if (r.conversation) put(r.conversation);
        if (typeof r.unread === "number") tellUnread(r.unread);
      }),
    [put],
  );
  const sendNew = async (text: string): Promise<string | null> => {
    if (!to) return "Pick who to write to first.";
    if (needNow) {
      // The trial's companies for today are used: said here, before anything is asked or quoted (price.ts).
      if (needNow.field === "identity" && !companyOpensNow(me)) return (await tellCapped(), "");
      const cost = unlockSendCost(me, needNow);
      if (needsSpendConfirm(cost) && me.credits >= cost) {
        const yes = await askSpend({ cost, what: spendWhat(needNow), credits: me.credits, noUndo: me.undosUsed, then: `Then your message to ${to.first} sends.`, go: needNow.field === "identity" ? "Open and send" : "Unlock and send" });
        if (!yes) return "";
      }
      const ok = await ui.unlock(needNow, { asked: true });
      if (ok === false) return "";
      setNeeds(null);
    }
    const seatMsg = (composeReason === "intro" || composeReason === "q") && to.seat;
    // The draft keeps the note's id: Send again after a dropped answer is the same note, never a second one.
    const d = drafts["new"];
    const cidFor = seatMsg ? to.seat!.engagementId : to.memberId;
    const cid = d?.cid && d.cidFor === cidFor && d.text.trim() === text ? d.cid : newCid();
    setDraft(me.id, "new", { text, merlin: d?.merlin ?? null, ...(d?.auto ? { auto: true } : {}), cid, cidFor });
    const r: ActAnswer = await send(seatMsg ? { type: "message.start", engagementId: to.seat!.engagementId, text, cid } : { type: "message.connect", memberId: to.memberId, text, cid });
    if (r.error && seatMsg && SEAT_LOCKED_FIRST.test(r.error)) {
      setNeeds({ entity: "engagement", id: to.seat!.engagementId, field: "operator" });
      return `To write to ${to.first}, unlock who held this seat first. Your message is kept.`;
    }
    if (r.error) return r.error;
    const c = r.conversation;
    if (c) {
      put(c);
      rememberOne(c);
      // An intro request is logged on the conversation, so a made intro and a win there are credited to it.
      if (composeReason === "intro" && !toSeat?.now && !toSeat?.undated) void trySave(toast, () => pipelineAct({ type: "pipeline.intro", conversationId: c.id }));
      setReason(null);
      openThread(c.id);
    }
    toast(r.message || "Sent.");
    return null;
  };
  const openReplies = useCallback(
    (x: { id: string }) => {
      if (!open?.id) return;
      setDetails(false);
      setRe({ conv: open.id, id: x.id });
    },
    [open?.id],
  );
  /** Who can be named with @ in the pod that is open. */
  const others = useMemo(() => (open?.pod?.people ?? []).filter((p) => !p.me), [open?.pod?.people]);
  const closeShare = useCallback(() => setSharing(false), []);
  // Another conversation: its own card and its own Share are asked for again.
  useEffect(() => {
    if (v2) setDetails(false), setSharing(false), phone && setSide(false);
  }, [v2, phone, open?.id]);
  const sendReply = (c: ConversationRec, text: string): null => {
    sendNote(me.id, c.id, text);
    return null;
  };

  /* ----- the columns ----- */
  if (failed && !list)
    return (
      <div className="ms2 ms2-wait" role="alert">
        <p>{failed}</p>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  if (!list && v2) return <Bones2 phone={phone} />;
  if (!list)
    return head ? (
      <>
        {head({ all: null, onNew: () => setFinding(true) })}
        <Bones />
      </>
    ) : (
      <Bones />
    );

  const lead = open ? tctx.leads.get(open.id) ?? null : null;
  const kind: Kind | null = open ? kindOf(open, tctx) : null;
  const whoId = m === "compose" ? to?.memberId : open?.with.id;
  const rec = whoId ? recByMember.get(whoId) ?? null : null;
  const both = (whoId && [...(peers?.serve ?? []), ...(peers?.know ?? [])].find((p) => (p.memberId ?? p.id) === whoId)?.both[0]) || null;
  const named = (id?: string) => {
    const i = id ? app.byId.get(id) : undefined;
    return i && !i.c.hidden ? i : null;
  };
  const coNamed = (name: string | null) => (name ? (rec?.seats ?? []).map((s) => named(s.co)).find((i) => i?.c.name === name) ?? null : null);
  // "Fractional CFO at Halcyon Freight": only where they are now, at a company open to the member.
  const title = (m === "compose" ? to?.title : open?.with.title) || rec?.title || "";
  const nowAt = [...(rec?.seats ?? [])].filter((s) => s.now && named(s.co)).sort((a, b) => Number(b.co === open?.about.companyId) - Number(a.co === open?.about.companyId))[0];
  const role = title && nowAt && !/ at /.test(title) ? `${title} at ${named(nowAt.co)!.c.name}` : title;
  const coId = m === "compose" ? to?.seat?.companyId : open ? (lead ? lead.company : open.about.companyId) : null;
  // Nobody to show for a pod, or for someone who left Merlin: the panel stays closed.
  const about: About | null = (open && !open.pod && !hasLeft(open)) || (m === "compose" && to)
    ? {
        who: open ? open.with : { id: to!.memberId, name: to!.name, first: to!.first, title: to!.title, pic: to!.pic },
        rec,
        both,
        role,
        intro: open ? introMap.get(open.id) ?? null : null,
        co: coId ? { id: coId, label: lead ? (lead.side === "to-you" ? "Referred to you" : "You referred") : "The company in question", words: open ? companyWords(open, lead) : "", seat: open && !lead ? [open.about.seat, open.about.years].filter(Boolean).join(", ") : open ? lead?.role ?? "" : toSeat?.role ?? "" } : null,
      }
    : null;
  const reAt = re && re.conv === open?.id ? re : null;
  const toggleDetails = () => {
    if (reAt) setRe(null);
    if (!v2) detailsOpen = !details;
    setDetails(reAt && !phone ? true : !details);
  };
  const back = phone ? () => setPhoneOpen(false) : undefined;

  const center =
    outside && cur ? (
      <section className="ms2-th ms2-outside" aria-labelledby="ms2-outside-h" data-outside={cur.id}>
        <div className="ms2-blank">
          <h2 id="ms2-outside-h">No conversation open</h2>
          <p>
            Your conversation with {formerLine(` ${cur.with.first || cur.with.name}`).trim()} isn&apos;t in {scopeWords(filterLabel, filter, "")}.
          </p>
          <button type="button" className="m-btn m-btn-secondary" onClick={showAll}>
            Show all
          </button>
        </div>
      </section>
    ) : m === "thread" && open ? (
      <Thread
        key={open.id}
        c={open}
        notes={openNotes}
        member={me.id}
        role={role}
        bothCo={coNamed(both)}
        kind={kind!}
        lead={lead}
        both={both}
        details={details}
        seeCard={!!head}
        onDetails={toggleDetails}
        onRead={onRead}
        onOlder={loadOlder}
        put={put}
        onBack={back}
        m2={
          v2
            ? {
                side,
                onSide: () => (setSide(!side), phone || (sideOpen = !side)),
                dir,
                title: open.with.title || rec?.title || "",
                openRe: reAt ? reAt.re ?? reAt.id : null,
                onReply: openReplies,
                spot: spot?.conv === open.id ? spot.id : null,
                onSpot: () => setSpot(null),
                replies: (acts, onReport) => {
                  const root = reAt!.re ?? reAt!.id;
                  return (
                    <Replies
                      key={root}
                      c={open}
                      at={reAt!}
                      notes={notes.filter((n) => n.conv === open.id && n.re === root)}
                      member={me.id}
                      me={{ id: me.id, name: me.name, pic: me.picture }}
                      phone={phone}
                      can={open.canSend && !hasLeft(open)}
                      onClose={() => setRe(null)}
                      acts={acts}
                      onReport={onReport}
                      box={(m) => (
                        <Composer
                          k={`${open.id}:${root}`}
                          label={m.mine ? "Write a reply" : `Reply to ${m.who ?? open.with.first}`}
                          hint={m.mine ? "Write a reply" : `Reply to ${m.who ?? open.with.first}`}
                          to=""
                          share="none"
                          names={others}
                          canSend={open.canSend}
                          ai={null}
                          setAi={setAi}
                          conversationId={null}
                          template={() => ""}
                          onSend={async (t) => (sendNote(me.id, open.id, t, undefined, root), null)}
                          instant
                          focus
                        />
                      )}
                    />
                  );
                },
                over: sharing && <Share onClose={closeShare} onShare={(co) => void sendNote(me.id, open.id, "", co)} />,
              }
            : undefined
        }
        composer={
          <Composer
            key={open.id}
            k={open.id}
            label={open.pod ? (v2 ? `Write to ${open.with.name}` : "Write to your pod") : `Reply to ${open.with.first}`}
            to={open.pod ? (v2 ? open.with.name : "Your pod") : open.with.first}
            share={v2 ? { open: sharing, toggle: () => setSharing((x) => !x) } : undefined}
            names={v2 ? others : undefined}
            canSend={open.canSend}
            ai={ai}
            setAi={setAi}
            conversationId={open.id}
            template={(short) =>
              draftMessage(
                {
                  reason: "reply",
                  to: open.with.first,
                  me: meFacts,
                  company: (lead ? lead.name : open.about.company && open.about.company !== HIDDEN_COMPANY ? open.about.company : null) ?? null,
                  kind: kind!,
                  mine: open.started,
                  lead: lead ? { side: lead.side === "to-you" ? "in" : "out", taken: lead.status === "taken" } : null,
                },
                voice,
                short,
              )
            }
            onSend={async (t) => sendReply(open, t)}
            instant
            focus={!phone}
          />
        }
      />
    ) : m === "compose" && to ? (
      <NewThread
        key={to.memberId}
        to={to}
        seat={toSeat}
        reason={composeReason}
        m2={v2}
        onReason={startWith}
        onBack={back ?? (first ? () => setMode("thread") : undefined)}
        composer={
          <Composer
            key={to.memberId}
            k="new"
            label={`Your message to ${to.first}`}
            share={v2 ? "none" : undefined}
            to={to.first}
            canSend
            ai={null}
            setAi={setAi}
            conversationId={null}
            template={(short) => draftMessage(composeFacts(composeReason, to), voice, short)}
            onSend={sendNew}
            sendText={needNow ? `${needNow.field === "identity" ? "Open the company and send" : "Unlock and send"} · ${unlockSendPrice(me, needNow)}` : undefined}
            focus={!phone}
          />
        }
      />
    ) : (
      <section className={v2 ? "m2-th" : "ms2-th"} />
    );
  const detail = about && (
    <Details
      x={about}
      entries={pipe?.entries ?? []}
      onProfile={() => (openFractionalFor(about.who.id!), app.openPage("fractionals"))}
      onPass={setPassing}
      onClose={toggleDetails}
    />
  );
  const over = (
    <>
      {finding && v2 && <Find2 all={all} tctx={tctx} people={people} write={writing} onOpen={openThread} onPerson={writeTo} onClose={() => setFinding(false)} />}
      {finding && !v2 && <Switcher all={all} tctx={tctx} people={people} onOpen={openThread} onPerson={writeTo} onAll={searchAll} onClose={() => setFinding(false)} />}
      {passing && <PassSheet company={passing} from="record" infos={app.infos} onClose={() => (setPassing(null), void load())} />}
    </>
  );
  const top = head?.({ all, onNew: () => setFinding(true) }) ?? null;
  const listCol = <List bare={!!head} all={all} shown={shown} on={phone ? null : open?.id ?? null} filter={filter} setFilter={pickFilter} tctx={tctx} drafts={drafts} notes={notes} onOpen={openThread} onHover={warmThread} onFind={() => setFinding(true)} showAll={showAll} />;
  const firstCard = <FirstNote picks={dir && peers ? picks : null} seatOf={(p) => seatInfo(p.seat)} onWrite={(p) => writeTo(p.memberId)} onAll={() => app.openPage("fractionals")} />;
  const firstNote = top ? (
    <>
      {top}
      {firstCard}
    </>
  ) : (
    firstCard
  );

  if (v2 && !first) {
    const find = (write: boolean) => (setWriting(write), setFinding(true));
    const list2 = <List2 phone={phone} all={all} shown={shown} on={phone ? null : open?.id ?? null} filter={filter} setFilter={pickFilter} tctx={tctx} drafts={drafts} notes={notes} onOpen={openThread} onHover={warmThread} onFind={() => find(false)} onNew={() => find(true)} showAll={showAll} />;
    const solo = !!open?.pod && (open.pod.people?.length ?? 1) < 2 && !open.messages.length;
    const beside = !open || m !== "thread" || solo ? null : open.pod ? <PodPanel c={open} /> : <PersonPanel first={open.with.first} rec={rec} dir={dir} />;
    const sideName = open?.pod ? `About ${open.with.name}` : `About ${about?.who.first ?? ""}`;
    if (phone)
      return (
        <div className="ms2 ms2-phone m2-phone">
          {list2}
          {phoneOpen && (open || outside || (m === "compose" && to)) && (
            <PhoneLayer onClose={() => setPhoneOpen(false)}>
              {center}
              {open?.pod && side && (
                <PhoneSheet label={sideName} title={open.with.name} onClose={() => setSide(false)}>
                  {beside}
                </PhoneSheet>
              )}
              {details && detail && (
                <DetailsLayer label={sideName} onClose={toggleDetails}>
                  {detail}
                  {!open?.pod && beside}
                </DetailsLayer>
              )}
            </PhoneLayer>
          )}
          {over}
        </div>
      );
    const card = details && detail;
    // A narrower window has no room for the panel beside a person: what they open for the member is under their card.
    const wide = window.innerWidth >= SIDE_FROM;
    return (
      <div className="ms2 m2-ws">
        {list2}
        <div className="m2-card">
          {center}
          {reAt ? null : card ? (
            <aside className="ms2-dt m2-side card" aria-label={sideName}>
              {detail}
              {!wide && beside}
            </aside>
          ) : (
            beside &&
            (open?.pod
              ? side && (
                  <aside className="m2-side" aria-label={sideName}>
                    {beside}
                  </aside>
                )
              : wide && open && <PersonPanel first={open.with.first} rec={rec} dir={dir} label={sideName} />)
          )}
        </div>
        {over}
      </div>
    );
  }
  if (phone)
    return (
      <div className="ms2 ms2-phone">
        {!first && top}
        {first ? firstNote : listCol}
        {phoneOpen && (open || outside || (m === "compose" && to)) && (
          <PhoneLayer onClose={() => setPhoneOpen(false)}>
            {center}
            {details && detail && (
              <DetailsLayer label={`About ${about.who.first}`} onClose={toggleDetails}>
                {detail}
              </DetailsLayer>
            )}
          </PhoneLayer>
        )}
        {over}
      </div>
    );
  if (first && m === "thread")
    return (
      <div className="ms2">
        {firstNote}
        {over}
      </div>
    );
  return (
    <div className="ms2">
      {top}
      <div className={`ms2-cols${details && detail ? " det" : ""}${first ? " solo" : ""}`}>
        {!first && listCol}
        {center}
        {details && detail && (
          <aside className="ms2-dt" aria-label={`About ${about.who.first}`}>
            {detail}
          </aside>
        )}
      </div>
      {over}
    </div>
  );
}

/** The same for the new Messages. */
function Bones2({ phone }: { phone: boolean }) {
  const s = phone ? 44 : 36;
  return (
    <div className={phone ? "ms2 m2-phone" : "ms2 m2-ws"} role="status" aria-label="Loading your messages">
      <section className="m2-list" aria-hidden>
        <header className="m2-list-h">
          <h1>Messages</h1>
        </header>
        <div className="m2-rows">
          {[110, 80, 130, 100, 120, 90].map((w, i) => (
            <div key={i} className="m2-row">
              <i className="ms2-bone ms2-av" style={{ width: s, height: s }} />
              <i className="ms2-bone" style={{ height: 14, width: w }} />
              <span />
              <p className="wide">
                <i className="ms2-bone" style={{ height: 12, width: w + 40 }} />
              </p>
            </div>
          ))}
        </div>
      </section>
      {!phone && <div className="m2-card" aria-hidden />}
    </div>
  );
}

/** While the first answer is on its way: the page's own shape, so nothing moves when it lands. */
function Bones() {
  return (
    <div className="ms2" role="status" aria-label="Loading your messages">
      <div className="ms2-cols" aria-hidden>
        <div className="ms2-list">
          <div className="ms2-list-h">
            <div className="ms2-list-t">
              <i className="ms2-bone" style={{ height: 26, width: 220 }} />
              <i className="ms2-bone" style={{ height: 44, width: 44 }} />
            </div>
            <i className="ms2-bone" style={{ height: 46 }} />
            <i className="ms2-bone" style={{ height: 36, width: 220, borderRadius: 99 }} />
          </div>
          <div className="ms2-rows">
            {[130, 110, 150, 120, 140, 100].map((w) => (
              <div key={w} className="ms2-row">
                <i className="ms2-bone ms2-av" />
                <i className="ms2-bone" style={{ height: 16, width: w }} />
                <i />
                <i className="ms2-bone ms2-row-last" style={{ height: 14 }} />
              </div>
            ))}
          </div>
        </div>
        <div className="ms2-th">
          <div className="ms2-th-h">
            <i className="ms2-bone ms2-av" />
            <i className="ms2-bone" style={{ height: 20, width: 180 }} />
          </div>
          <div className="ms2-sc">
            <div className="ms2-sc-in ms2-bone-m">
              {[320, 220, -300, 400, 260].map((w) => (
                <i key={w} className="ms2-bone" style={{ height: 48, width: Math.abs(w), maxWidth: "80%", borderRadius: 18, alignSelf: w < 0 ? "flex-end" : undefined }} />
              ))}
            </div>
          </div>
          <div className="ms2-cp">
            <i className="ms2-bone" style={{ height: 58, borderRadius: 16, margin: "8px max(20px, calc((100% - 820px) / 2)) 38px" }} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** A phone's panel about a pod, over its conversation. */
function PhoneSheet({ label, title, onClose, children }: { label: string; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "trap" });
  return (
    <div ref={ref} className="m2-sheet" role="dialog" aria-modal="true" aria-label={label}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="m2-ib" aria-label="Close" onClick={onClose}>
          <Ic n="x" />
        </button>
      </header>
      {children}
    </div>
  );
}

/** A phone's conversation or new message: the visible part of the screen, so the composer rides above the keyboard. Esc closes it. */
function PhoneLayer({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      el.style.height = `${vv.height}px`;
      el.style.transform = `translateY(${vv.offsetTop}px)`;
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, []);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  // On the one overlay system: the layer takes focus, Tab stays inside, Escape closes it, focus goes back.
  useLayer(ref, { onEscape: onClose, tab: "trap", first: (root) => root });
  return (
    <div ref={ref} className="ms2-layer" role="dialog" aria-modal tabIndex={-1} aria-label="Conversation">
      {children}
    </div>
  );
}
