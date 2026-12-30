"use client";

/**
 * Community, Fractionals (owner, Dec 23, 2026): up to three fractionals who can open a door for the member (doors.ts),
 * then everyone, best fit first. One search, the choices with their counts, and every filter behind All filters.
 *
 *   All           the cards, then the list
 *   Connected     who the member is connected with and why, who asked them, who they asked
 *   the others    Your kind of client, In your contacts, Referred you a company
 *
 * A name opens their card (Message, Refer a company, Team up; Seats, Evidence, Connection).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type MouseEventHandler, type ReactNode, type RefObject } from "react";
import { useMore, usePlace } from "../../../../ui/place";
import type { FractionalRec } from "@/lib/tableTypes";
import { KNOWN_WORDS, connectedLine, type ConnectedPerson, type PeerRec } from "@/lib/peersCore";
import { INVITE_EARN_RULE } from "@/lib/tableFields";
import { connectStage } from "@/lib/connectCore";
import { useToast } from "../../../../ui/shared";
import { useApp } from "../../../shell/pages";
import { ConnectButton } from "../../../Messages";
import { ConnectWrite } from "../../../ConnectInvite";
import { loadPeers, type usePeers } from "../../../peersStore";
import { connectMember, connectNotNow } from "../../../growStore";
import { sharedOf, type SeatAt, type useFractionals } from "../../../Fractionals";
import { CardPanel, MutedList, RowAction, YourCard } from "../../../fractionals/FractionalsPage";
import { FX_CHIPS, FX_VIEWS, doneFirstCard, doneStartPlace, doneWantMember, isFirstCard, peekWantMember, startPlaceNow, fxAny, fxChipCounts, fxDropPart, fxFind, fxFlip, fxMerge, fxNone, fxPickers, fxRows, fxSearch, fxStateWords, fxViewCounts, keyOf, leadTitle, type FxChip, type FxCtx, type FxFilters, type FxPart, type FxView } from "../../../fractionalsModel";
import { plural, useMedia } from "../../../hooks";
import { usePipeline } from "../../../pipelineStore";
import { useTargets } from "../../data";
import { coName } from "../../model";
import { useStill } from "../../still";
import { ViewsAct } from "../../viewsAct";
import { Av, Failed, Sheet } from "../parts";
import { WIc } from "../icons";
import { InviteSheetBody } from "./InviteSheet";
import { fractionalsHead } from "./heads";
import { DOORS_MAX, doorLine, doorsOf, doorsWant, mayHaveDoors, rowsKept, seatWords, shortTitle, type Door } from "./doors";
import { Chain, CpWait, DoorsWait, HowCredits, Side } from "./pieces";

type Peers = ReturnType<typeof usePeers>["view"];
type View = FxView | "connected";
const STEP = 60;
const nameOf = (r: FractionalRec) => r.name ?? "A fractional";
const firstOf = (r: FractionalRec) => r.first ?? "them";
const VIEW_WORDS: Record<FxView, string> = { all: "All", same: "Your kind of client", know: "In your contacts", passed: "Referred you a company" };
/** The app's "Unlocked" chip reads as what it is here. */
const CHIP_WORDS: Record<string, string> = { unlocked: "Opened by you" };
const PICK_WORDS = { fn: "Function", level: "Level", industry: "Industry they serve", region: "Region they serve" } as const;
type Pick = keyof typeof PICK_WORDS;
const num = (n: number) => n.toLocaleString("en-US");

export interface FxFiltersLook {
  chips: { key: FxChip; label: string; n: number; on: boolean }[];
  onChip: (k: FxChip) => void;
  lists: { k: Pick; title: string; on: string; options: [string, number][] }[];
  onPick: (k: Pick, v: string) => void;
  clear: () => void;
  close: () => void;
  /** What the main button says: how many show now. */
  show: string;
}
/** What the page works out, for the look that draws it. */
export interface FxLook {
  /** The page's one sentence. Undefined while it is worked out. */
  line?: string;
  openInvite: () => void;
  failed: boolean;
  retry: () => void;
  /** The people are in. `settled`: the ones who can open a door too. */
  ready: boolean;
  settled: boolean;
  inConnected: boolean;
  connected: ReactNode;
  noOne: ReactNode;
  onNow: ReactNode;
  state: ReactNode;
  mutedList: ReactNode;
  doors: Door[];
  doorsN: number | null;
  rows: FractionalRec[];
  shown: FractionalRec[];
  /** The people already on screen stay where they stand (this file, "People stay where they stand"): how many rows are held for the first group while it is worked out, the row a late one goes in after (null while that is measured), taps left alone as it comes, and no new label on a phone's row. */
  held: number;
  after: number | null;
  still: MouseEventHandler;
  list: RefObject<HTMLElement | null>;
  asDrawn: (r: FractionalRec) => boolean;
  total: number;
  scoped: boolean;
  more: () => void;
  end: RefObject<HTMLDivElement | null>;
  views: { k: View; label: string; n?: number }[];
  viewOn: View;
  onView: (k: View) => void;
  text: string;
  setText: (t: string) => void;
  box: RefObject<HTMLInputElement | null>;
  keep: () => void;
  clearSearch: () => void;
  filtersOn: number;
  openFilters: () => void;
  openYou: () => void;
  open: (id: string) => void;
  reload: () => Promise<void>;
  known: (r: FractionalRec) => boolean;
  muted: (r: FractionalRec) => boolean;
}

/** The list's filters, kept as short choices: "c:diff", "fn:Sales". */
function useFxPlace(name: string): [FxFilters, (x: FxFilters | ((was: FxFilters) => FxFilters)) => void] {
  const [v, setV] = usePlace<string[]>(name, NO_FX);
  const f = useMemo(() => {
    const out = fxNone();
    for (const x of v) {
      const [k, w] = [x.slice(0, x.indexOf(":")), x.slice(x.indexOf(":") + 1)];
      if (k === "c") out.chips.push(w as FxChip);
      else out[k as Pick] = w;
    }
    return out;
  }, [v]);
  const now = useRef(f);
  now.current = f;
  const set = useCallback(
    (x: FxFilters | ((was: FxFilters) => FxFilters)) => {
      const to = (now.current = typeof x === "function" ? x(now.current) : x);
      setV([...to.chips.map((c) => `c:${c}`), ...(["fn", "level", "region", "industry"] as const).flatMap((k) => (to[k] ? [`${k}:${to[k]}`] : []))]);
    },
    [setV],
  );
  return [f, set];
}
const NO_FX: string[] = [];

export function FractionalsView({ records, data, failed, load, peers, peersFailed, startConnected, look }: { look?: { Page: ComponentType<{ x: FxLook }>; Filters: ComponentType<{ x: FxFiltersLook }> }; records: FractionalRec[]; data: ReturnType<typeof useFractionals>["data"]; failed: ReturnType<typeof useFractionals>["failed"]; load: () => Promise<void>; peers: Peers; peersFailed: boolean; /** Counts up each time another page asks for the Connected list. */ startConnected: number }) {
  const c = useApp();
  const me = c.me;
  const toast = useToast();
  const hasIcp = !!me.icp && !!(me.icp.industries.length || me.icp.employees.length || me.icp.revenue.length || me.icp.countries.length);
  const [view, setView] = usePlace<View>("fr.view", "all");
  useEffect(() => void (startConnected && setView("connected")), [startConnected]);
  const [f, setF] = useFxPlace("fr.filters");
  const [text, setText] = usePlace<string>("fr.q", "");
  const [q, setQ] = useState(text);
  const [open, setOpen] = usePlace<string | null>("fr.open", null, { sheet: true });
  const [you, setYou] = useState(false);
  const [invite, setInvite] = useState(false);
  const [filters, setFilters] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  // Debounced: the list follows the box within a breath of the last key, never on every half-typed letter of a long list.
  useEffect(() => {
    const t = setTimeout(() => setQ(text), text.length < q.length ? 0 : 90);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  // FUNC-10: a Messages thread's Profile asks for that member's card (fractionalsModel.ts openFractionalFor).
  const [wantMember] = useState(() => peekWantMember());
  const openMember = (memberId: string) => {
    const r = records.find((x) => x.memberId === memberId);
    if (r) setOpen(r.id);
    else toast("Their card isn't listed in Fractionals.");
  };
  useEffect(() => {
    if (!wantMember || !data || !peers) return;
    doneWantMember();
    openMember(wantMember);
  }, [wantMember, data, peers, records]); // eslint-disable-line react-hooks/exhaustive-deps
  // An old link to a record (?fr=) or to the record a seat is on (?fs=): its card, once.
  const [addr] = useState(() => startPlaceNow());
  useEffect(() => {
    if (!data || !peers) return;
    doneStartPlace();
    const r = addr.rec || addr.seat ? records.find((x) => x.id === addr.rec || x.seats.some((s) => s.id === addr.seat)) : null;
    if (r) setOpen(r.id);
  }, [addr, data, peers]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx: FxCtx = useMemo(() => {
    const know = new Map<string, { from: string; why: string }>();
    for (const k of peers?.know ?? []) if (k.known) know.set(k.memberId ?? k.id, { from: k.known.from.map((x) => KNOWN_WORDS[x]).join(", "), why: k.known.why });
    const passed = new Set((peers?.inbox ?? []).map((l) => l.who.id));
    return { myFn: data?.fn ?? me.function ?? null, hasIcp, know, passed };
  }, [peers, data, me.function, hasIcp]);
  const peerBy = useMemo(() => {
    const m = new Map<string, PeerRec>();
    for (const p of [...(peers?.serve ?? []), ...(peers?.know ?? [])]) m.set(p.memberId ?? p.id, p);
    return m;
  }, [peers]);
  const muted = useMemo(() => new Set((peers?.muted ?? []).map((m) => m.id)), [peers]);
  const seatIndex = useMemo(() => {
    const m = new Map<string, SeatAt>();
    for (const i of c.infos) for (const e of i.engs) m.set(e.id, { i, e });
    return m;
  }, [c.infos]);

  /* ---------- who can open a door ---------- */
  const targets = useTargets();
  const pipe = usePipeline();
  const doors = useMemo(() => {
    const going = new Set<string>();
    const hiring = new Set<string>();
    for (const r of targets.rows) {
      if (r.own) continue;
      if (r.open || r.saved) going.add(r.i.c.id);
      else if (r.hire && !r.hidden) hiring.add(r.i.c.id);
    }
    return doorsOf(records, { targets: going, hiring, muted });
  }, [records, targets.rows, muted]);
  /** Every read the cards and the counts rest on is in. The list itself waits for its own read only (`data`): people first, the cards after, in the place held for them. */
  const ready = !!data && (!!peers || peersFailed) && !targets.loading && (!!pipe.view || pipe.failed);

  /* ---------- the list ---------- */
  const vocab = useMemo(() => {
    const ind = new Set<string>();
    const fns = new Set<string>();
    for (const r of records) {
      for (const i of r.clients?.industries ?? []) ind.add(i);
      for (const x of r.fns ?? []) fns.add(x);
    }
    return { ind: [...ind], fns: [...fns] };
  }, [records]);
  const s = useMemo(() => fxSearch(q, vocab.ind, vocab.fns), [q, vocab]);
  const inConnected = view === "connected";
  const viewNow: FxView = s.view ?? (inConnected ? "all" : (view as FxView));
  const fNow = useMemo(() => fxMerge(f, s.f), [f, s.f]);
  const textRecs = useMemo(() => fxFind(records, s.words), [records, s.words]);
  const all = useMemo(() => fxRows(textRecs, viewNow, fNow, ctx), [textRecs, viewNow, fNow, ctx]);
  // The choices' counts follow the search: "eric c" counts only the people it shows.
  const counts = useMemo(() => fxViewCounts(textRecs, ctx), [textRecs, ctx]);
  const chipN = useMemo(() => fxChipCounts(textRecs, viewNow, fNow, ctx), [textRecs, viewNow, fNow, ctx]);
  const pickers = useMemo(() => (filters ? fxPickers(textRecs, viewNow, ctx, true) : null), [filters, textRecs, viewNow, ctx]);
  const [n, setN] = useMore("fr.rows", JSON.stringify([viewNow, fNow, s.words]), STEP);
  /** The list is scoped (a view other than All, a filter or a search): the cards step aside. */
  const scoped = viewNow !== "all" || fxAny(fNow) || s.words.length > 0;
  const showDoors = ready && !scoped && doors.length > 0;
  // A card's person is not on the list under it too.
  // People stay where they stand when the cards come after them: no row moves, and none turns into someone else's under a tap.
  // One column (a phone, a tablet): no place is held, and cards that come late go in just under the screen. Wider: their one row
  // is held, unless nobody can have a card or the member had none last time, and taps rest for half a second as it fills.
  const oneCol = useMedia("(max-width: 1000px)");
  const [last] = useState(cardsLast);
  const hold = !oneCol && last !== 0 && !scoped && !ready && (!data || mayHaveDoors(records));
  const still = useStill(hold && data ? HELD : NOT_HELD);
  const drawn = useRef<{ ids: string[]; held: boolean }>({ ids: [], held: false });
  if (scoped || inConnected) drawn.current = { ids: [], held: false };
  const late = drawn.current.ids.length > 0;
  const rows = useMemo(() => (ready && !scoped ? rowsKept(all, drawn.current.ids, new Set(doors.map((d) => d.r.id))) : all), [all, ready, scoped, inConnected, doors]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = rows.slice(0, n);
  if (!ready && !scoped && !inConnected && data) drawn.current = { ids: (look ? shown.slice(0, FIRST_ROWS) : shown).map((r) => r.id), held: hold };
  useEffect(() => void (ready && !scoped && saveCards(doors.length)), [ready, scoped, doors.length]);
  const list = useRef<HTMLElement>(null);
  /** The held place's height: the cards that fill it are never shorter, so the people under it stay. */
  const [tall, setTall] = useState<number>();
  const held = useCallback((x: HTMLDivElement | null) => void (x && setTall(x.offsetHeight)), []);
  /** The row the late cards stand after: the first one under the screen when they came. */
  const [after, setAfter] = useState<number | null>(null);
  const place = !showDoors || !late || drawn.current.held ? 0 : after;
  useLayoutEffect(() => {
    if (place === null) setAfter([...(list.current?.querySelectorAll("[data-fx-card]") ?? [])].filter((x) => x.getBoundingClientRect().top < window.innerHeight).length);
  }, [place]);
  const conns = peers?.connected ?? null;

  /** Enter: what the box understood becomes the page's own view and filters; the rest of the words stay in the box. */
  const keep = () => {
    const now = fxSearch(text, vocab.ind, vocab.fns);
    if (inConnected || !now.parts.length) return;
    if (now.view) setView(now.view);
    setF((x) => fxMerge(x, now.f));
    const rest = now.words.join(" ");
    setText(rest);
    setQ(rest);
  };
  const retype = (t: string) => (setText(t), setQ(t));
  const clearSearch = () => (retype(""), box.current?.focus());
  const clearAll = () => (retype(""), setF(fxNone()), setView("all"));
  const dropPart = (p: FxPart) => retype(fxDropPart(text, p));
  const onChip = (k: FxChip) => {
    if (inConnected) setView("all");
    const fromBox = s.parts.find((p) => p.kind === "chip" && p.key === k);
    if (fromBox) return dropPart(fromBox);
    setF(fxFlip(f, k));
  };
  const onPick = (k: Pick, v: string) => {
    if (inConnected) setView("all");
    const fromBox = s.parts.find((p) => p.kind === k);
    if (fromBox) dropPart(fromBox);
    setF({ ...f, [k]: fNow[k] === v ? "" : v });
  };
  const onView = (k: View) => {
    const fromBox = s.parts.find((p) => p.kind === "view");
    if (fromBox) dropPart(fromBox);
    // Connected is its own list: the filters are the directory's.
    if (k === "connected") setF(fxNone());
    setView(k);
  };
  const chipsOn = inConnected ? [] : f.chips.filter((k) => !s.f.chips.includes(k));
  const picked = inConnected ? [] : (Object.keys(PICK_WORDS) as Pick[]).filter((k) => !!f[k] && !s.f[k]);
  const parts = inConnected ? [] : s.parts;
  const onN = chipsOn.length + picked.length;

  const openRec = open ? records.find((r) => r.id === open) ?? null : null;
  const at = openRec ? all.findIndex((r) => r.id === openRec.id) : -1;
  // A scroll sentinel: the next rows load as the member reaches the end, with Show more kept for keyboards.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || rows.length <= n || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setN((x) => x + STEP), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length, n]);

  const views: { k: View; label: string; n?: number }[] = [{ k: "all", label: VIEW_WORDS.all }, { k: "connected", label: "Connected", n: ready || inConnected ? conns?.length : undefined }, ...FX_VIEWS.filter((v) => v.key !== "all").map((v) => ({ k: v.key as View, label: VIEW_WORDS[v.key], n: data ? counts[v.key] : undefined }))];
  const viewOn: View = inConnected ? "connected" : viewNow;
  const waiting = inConnected ? !peers && !peersFailed : !ready && !failed;
  // Over people already on screen the headline stays the one line it was.
  const head = oneCol && !scoped && !inConnected && data && all.length && (!ready || place !== 0) ? fractionalsHead({ view: viewOn, doors: 0, rows: all.length, scoped, connected: null }) : waiting ? null : fractionalsHead({ view: viewOn, doors: doors.length, rows: all.length, scoped, connected: conns ? conns.length : null });
  const noneYet = inConnected && conns?.length === 0 && !peers?.asks?.length;
  // Nobody connected yet: up to 5 on Merlin the member already knows, the people in their contacts first, then same clients.
  // Kept as drawn, so a row that was just asked says "Request sent" where it stands and no other row moves under the tap.
  const kept = useRef<{ q: string; ids: string[] } | null>(null);
  const known = (() => {
    if (!noneYet || !data || !peers) return [];
    const byId = new Map(records.map((r) => [r.id, r]));
    if (kept.current?.q !== q) {
      const asked = new Set((peers.asked ?? []).map((p) => p.id));
      const open = (r: FractionalRec) => !!r.memberId && !!r.name && !r.you && !r.locked && !r.connected && !muted.has(r.memberId) && !asked.has(r.memberId);
      const inOrder = [...fxRows(textRecs, "know", fxNone(), ctx), ...fxRows(textRecs, "same", fxNone(), ctx)].filter(open);
      kept.current = { q, ids: [...new Set(inOrder.map((r) => r.id))].slice(0, 5) };
    }
    return kept.current.ids.flatMap((id) => byId.get(id) ?? []);
  })();
  // Their title as the All list says it: their own, else what this member may see of their seats (the server's own record).
  const titleOf = (p: ConnectedPerson) => {
    const r = records.find((x) => x.memberId === p.id);
    const t = { title: p.title || (r?.title ?? ""), fn: p.fn ?? r?.fn ?? null };
    return t.title || t.fn ? leadTitle(t) : "";
  };
  const row = (r: FractionalRec) => <Row key={r.id} still={oneCol && drawn.current.ids.includes(r.id)} r={r} same={!!r.fits} known={ctx.know.has(keyOf(r))} muted={!!r.memberId && muted.has(r.memberId)} onOpen={() => setOpen(r.id)} reload={load} />;

  const cards = (
    <div className="cmx-doors" data-doors data-n={doors.length} style={late && drawn.current.held ? { minHeight: tall } : undefined} onClickCapture={still}>
      {doors.map((d, i) => (
        <DoorCard key={d.r.id} d={d} first={i === 0} onOpen={() => setOpen(d.r.id)} reload={load} />
      ))}
    </div>
  );


  const onNow = (parts.length > 0 || onN > 0) && (
        <div className="cmx-on" role="group" aria-label="Filters on">
          {parts.length > 0 && (
            <span className="cmx-on-heard" data-fx-understood>
              {parts.map((p) => (
                <Off key={p.kind + p.key} label={p.label} go={() => dropPart(p)} />
              ))}
            </span>
          )}
          {chipsOn.map((k) => (
            <Off key={k} label={CHIP_WORDS[k] ?? FX_CHIPS.find((x) => x.key === k)!.label} go={() => setF(fxFlip(f, k))} />
          ))}
          {picked.map((k) => (
            <Off key={k} label={f[k]} go={() => setF({ ...f, [k]: "" })} />
          ))}
          <button type="button" className="m-btn m-btn-ghost" onClick={clearAll}>
            Clear all
          </button>
        </div>
      );
  const state = (
      <span className="w-sr" role="status" data-fx-state>
        {inConnected ? "" : !data ? (failed ? "Fellow fractionals didn't load." : "Finding fractionals") : scoped ? `${plural(all.length, "fractional")} · ${fxStateWords(viewNow, fNow, s.words, CHIP_WORDS)}` : fxStateWords(viewNow, fNow, s.words, CHIP_WORDS)}
      </span>
  );
  const connected = (
        <>
      {noneYet && !data && !failed && <CpWait line="Loading people to connect with" />}
      {known.length > 0 && (
        <section className="cmx-sec" aria-label="People to connect with" data-conn="known">
          <span className="cmx-tab">People to connect with</span>
          <ul className="cmx-list">
            {known.map((r) => (
              <Row key={r.id} r={r} same={!!r.fits} known={ctx.know.has(keyOf(r))} knownFirst muted={false} onOpen={() => setOpen(r.id)} reload={load} act={<MemberConnect id={r.memberId!} first={firstOf(r)} peers={peers!} reload={load} row />} />
            ))}
          </ul>
        </section>
      )}
      <Connected peers={peers} failed={peersFailed} q={q} openMember={openMember} reload={load} shown={known.map((r) => r.memberId!)} titleOf={titleOf} />
    </>
  );
  const noOne = (
            <NoOne
              title={
                s.words.length
                  ? `No fractional matches "${s.words.join(" ")}".`
                  : fxAny(fNow)
                    ? "Nobody matches these filters."
                    : viewNow === "know"
                      ? "Nobody in your contacts is here yet."
                      : viewNow === "passed"
                        ? "No fractional has referred you a company yet."
                        : viewNow === "same" && !hasIcp
                          ? "Say who your clients are first."
                          : "Nobody matches."
              }
            >
              {s.words.length ? (
                <>
                  <button type="button" className="m-btn m-btn-primary" onClick={() => setInvite(true)}>
                    Invite {s.words.join(" ").slice(0, 40)}
                  </button>
                  <button type="button" className="m-btn m-btn-secondary" onClick={clearSearch}>
                    Clear search
                  </button>
                </>
              ) : fxAny(fNow) ? (
                <button type="button" className="m-btn m-btn-secondary" onClick={clearAll}>
                  Clear filters
                </button>
              ) : viewNow === "same" && !hasIcp ? (
                <button type="button" className="m-btn m-btn-primary" onClick={c.openProfile}>
                  Set your ideal client
                </button>
              ) : (
                <button type="button" className="m-btn m-btn-secondary" onClick={clearAll}>
                  Show everyone
                </button>
              )}
            </NoOne>
  );
  const mutedList = !inConnected && peers && peers.muted.length > 0 && (
        <div className="cmx-muted w3-host" data-muted>
          <MutedList list={peers.muted} />
        </div>
      );
  const sheets = (
    <>
      {you && (
        <Side onClose={() => setYou(false)} label="Your card">
          <YourCard me={me} mine={(data?.records ?? []).find((r) => r.you) ?? null} first={false} peers={peers} onClose={() => setYou(false)} onKnow={() => setYou(false)} phone={c.phone} />
        </Side>
      )}
      {invite && (
        <Sheet title="Invite a fractional" onClose={() => setInvite(false)} lg>
          <InviteSheetBody />
        </Sheet>
      )}
      {look && filters && pickers && (
        <look.Filters
          x={{
            chips: FX_CHIPS.filter((x) => (x.key !== "same" && x.key !== "diff") || ctx.myFn).map((x) => ({ key: x.key, label: CHIP_WORDS[x.key] ?? x.label, n: chipN[x.key], on: !inConnected && fNow.chips.includes(x.key) })),
            onChip,
            lists: (Object.keys(PICK_WORDS) as Pick[]).filter((k) => pickers[k].length).map((k) => ({ k, title: PICK_WORDS[k], on: inConnected ? "" : fNow[k], options: pickers[k] })),
            onPick,
            clear: clearAll,
            close: () => setFilters(false),
            show: scoped ? `Show ${plural(all.length, "fractional")}` : "Show everyone",
          }}
        />
      )}
      {!look && filters && pickers && (
        <Sheet
          title="All filters"
          onClose={() => setFilters(false)}
          lg
          foot={
            <>
              <button type="button" className="m-btn m-btn-ghost" onClick={clearAll}>
                Clear all
              </button>
              <button type="button" className="m-btn m-btn-primary" onClick={() => setFilters(false)}>
                {scoped ? `Show ${plural(all.length, "fractional")}` : "Show everyone"}
              </button>
            </>
          }
        >
          <FilterGroup title="Show only">
            {FX_CHIPS.filter((x) => (x.key !== "same" && x.key !== "diff") || ctx.myFn).map((x) => {
              const on = !inConnected && fNow.chips.includes(x.key);
              return (
                <button key={x.key} type="button" data-fx-chip={x.key} aria-pressed={on} disabled={!on && !chipN[x.key]} onClick={() => onChip(x.key)}>
                  {CHIP_WORDS[x.key] ?? x.label} ({num(chipN[x.key])})
                </button>
              );
            })}
          </FilterGroup>
          {(Object.keys(PICK_WORDS) as Pick[]).map((k) =>
            pickers[k].length ? (
              <FilterGroup key={k} title={PICK_WORDS[k]}>
                {pickers[k].map(([v, m]) => (
                  <button key={v} type="button" data-fx-pick={k} aria-pressed={fNow[k] === v} onClick={() => onPick(k, v)}>
                    {v} ({num(m)})
                  </button>
                ))}
              </FilterGroup>
            ) : null,
          )}
        </Sheet>
      )}
      {openRec && (
        <Side
          onClose={() => (doneFirstCard(), setOpen(null))}
          label={`Card of ${nameOf(openRec)}`}
          foot={
            isFirstCard(openRec.memberId) ? (
              <button type="button" className="m-btn m-btn-primary cm3-on" data-first-on onClick={() => (doneFirstCard(), setOpen(null), c.openPage("today"))}>
                Show me companies
              </button>
            ) : canNote(openRec) ? (
              <OwnNote r={openRec} reload={load} />
            ) : null
          }
        >
          <CardPanel
            key={openRec.id}
            r={openRec}
            peer={peerBy.get(keyOf(openRec))}
            know={ctx.know.get(keyOf(openRec))}
            leadsWith={[...(peers?.inbox ?? []), ...(peers?.sent ?? [])].filter((l) => !!openRec.memberId && l.who.id === openRec.memberId)}
            muted={!!openRec.memberId && muted.has(openRec.memberId)}
            myFn={ctx.myFn}
            pos={at >= 0 ? (scoped ? `${at + 1} of ${num(all.length)}` : `Number ${at + 1} in this list`) : "Not in this view"}
            onMove={(d: number) => {
              const next = all[at < 0 ? 0 : at + d];
              if (next) setOpen(next.id);
            }}
            onClose={() => setOpen(null)}
            seatIndex={seatIndex}
            waiting={c.waiting}
            reload={load}
            phone={c.phone}
            connect={openRec.memberId && !openRec.connected && peers ? <MemberConnect id={openRec.memberId} first={firstOf(openRec)} peers={peers} reload={load} /> : null}
          />
        </Side>
      )}
    </>
  );
  // The look of Dec 28, 2026 (RN_COMM3) draws the same list, search and choices its own way: community/new/FractionalsTable.tsx.
  if (look)
    return (
      <>
        <look.Page
          x={{ line: head === null ? undefined : ready && place === 0 && viewNow === "all" && !inConnected && !scoped && doors.length ? doorsWant(doors.length) : head ?? "", openInvite: () => setInvite(true), failed: !!failed && !data, retry: () => void load(), ready: !!data, settled: ready, inConnected, connected, noOne, onNow, state, mutedList, doors: showDoors ? doors : [], held: hold ? last ?? DOORS_MAX : 0, after: place, still, list, asDrawn: (r) => oneCol && drawn.current.ids.includes(r.id), doorsN: ready ? doors.length : null, rows, shown, total: all.length, scoped, more: () => setN((v) => v + STEP), end, views, viewOn, onView, text, setText, box, keep, clearSearch, filtersOn: onN, openFilters: () => setFilters(true), openYou: () => setYou(true), open: setOpen, reload: load, known: (r) => ctx.know.has(keyOf(r)), muted: (r) => !!r.memberId && muted.has(r.memberId) }}
        />
        {sheets}
      </>
    );

  return (
    <>
      <ViewsAct>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => setYou(true)} data-your-card>
          Your card
        </button>
      </ViewsAct>
      <div className="cmx-hd">
        <h1 className="cmx-h1" tabIndex={-1} aria-busy={waiting || undefined}>
          {head ?? (failed && !data ? "Meet other fractionals." : <span className="cmx-bone cmx-bone-h1"><span className="w-sr">Fractionals</span></span>)}
        </h1>
        <button type="button" className={`m-btn ${noneYet ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => setInvite(true)} title={INVITE_EARN_RULE}>
          <WIc n="plus" /> Invite a fractional
        </button>
      </div>
      <form
        className="cmx-find"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          keep();
        }}
      >
        <WIc n="search" />
        <input
          ref={box}
          data-fx-search
          type="search"
          enterKeyHint="search"
          value={text}
          maxLength={160}
          aria-label="Search fractionals by name, function, industry or client"
          placeholder={inConnected ? "Name or function" : "Name, function, industry or client"}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && text && (e.stopPropagation(), clearSearch())}
        />
        {text && (
          <button type="button" className="cmx-find-x" aria-label="Clear search" onClick={clearSearch}>
            <WIc n="x" />
          </button>
        )}
      </form>
      <div className="cmx-chips" role="group" aria-label="Show">
        {views.map((v) => (
          <button key={v.k} type="button" data-fx-view={v.k} aria-pressed={viewOn === v.k} onClick={() => onView(v.k)}>
            {v.label}
            {v.n != null ? ` (${num(v.n)})` : ""}
          </button>
        ))}
        <button type="button" className="m-fchip" aria-haspopup="dialog" data-fx-filters onClick={() => setFilters(true)}>
          All filters{onN ? ` (${onN} on)` : ""}
        </button>
      </div>
      {onNow}
      {state}

      {inConnected ? (
        connected
      ) : !data && failed ? (
        <Failed what="Fellow fractionals" retry={() => void load()} />
      ) : !data || (!ready && !all.length) ? (
        <CpWait line="Loading fellow fractionals" cards={hold ? "doors" : undefined} />
      ) : (
        <>
          {hold && <DoorsWait at={held} />}
          {showDoors && place === 0 && cards}
          {!all.length ? (
            noOne
          ) : rows.length > 0 ? (
            <section className="cmx-sec" aria-label={scoped ? "Fractionals" : "Everyone"} onClickCapture={still}>
              {!scoped && (
                <>
                  <span className="cmx-tab">Everyone</span>
                  <h2 className="cmx-h2">{(showDoors && place === 0) || hold ? "More fractionals, best fit first." : "All fractionals, best fit first."}</h2>
                </>
              )}
              <ul className="cmx-list" data-fx-list ref={(x) => void (list.current = x)}>
                {(place ? shown.slice(0, place) : shown).map(row)}
              </ul>
              {!!place && cards}
              {!!place && shown.length > place && <ul className="cmx-list">{shown.slice(place).map(row)}</ul>}
            </section>
          ) : null}
          <div ref={end} aria-hidden />
          {rows.length > n && (
            <button type="button" className="m-btn m-btn-secondary cmx-more" onClick={() => setN((x) => x + STEP)}>
              Show {Math.min(STEP, rows.length - n)} more
            </button>
          )}
        </>
      )}
      {mutedList}
      <div className="cmx-foot">
        <button type="button" className="m-btn m-btn-secondary cmx-phone" onClick={() => setYou(true)}>
          Your card
        </button>
        {!inConnected && <HowCredits />}
      </div>

      {sheets}
    </>
  );
}

/** Connect with a member on Merlin itself: a request, or the yes to theirs (lib/connectAsk.ts). No email is asked for or sent. */
function useConnect(reload?: () => Promise<void>) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, first: string, yes: boolean) => {
    setBusy(id);
    const r = yes ? await connectMember(id) : await connectNotNow(id);
    if (!r.error) await Promise.all([loadPeers(true), yes ? reload?.() : undefined]);
    setBusy(null);
    toast(r.error ?? (yes ? r.message ?? "" : `${first} is not told.`), !!r.error);
  };
  return { busy, run };
}
function MemberConnect({ id, first, peers, reload, row }: { id: string; first: string; peers: NonNullable<Peers>; reload: () => Promise<void>; row?: boolean }) {
  const { busy, run } = useConnect(reload);
  if (peers.connected?.some((p) => p.id === id)) return null;
  if (peers.asked?.some((p) => p.id === id)) return <span className="cmx-sent">Request sent</span>;
  if (row)
    return (
      <button type="button" className="m-btn m-btn-secondary" disabled={!!busy} onClick={() => void run(id, first, true)} data-member-connect>
        Connect<span className="w-sr"> with {first}</span>
      </button>
    );
  return (
    <button type="button" className="fy-link" disabled={!!busy} onClick={() => void run(id, first, true)} data-member-connect>
      <WIc n="plus" /> Connect with {first}
    </button>
  );
}

const Off = ({ label, go }: { label: string; go: () => void }) => (
  <button type="button" className="cmx-off" aria-label={`Remove ${label}`} onClick={go}>
    {label} <WIc n="x" />
  </button>
);
const FilterGroup = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="cmx-fg" role="group" aria-label={title}>
    <h3>{title}</h3>
    <div className="cmx-chips wrap">{children}</div>
  </div>
);
const NoOne = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="cmx-card" data-fx-empty>
    <h2 className="cmx-h3">{title}</h2>
    {children && <div className="cmx-acts">{children}</div>}
  </div>
);

const canNote = (r: FractionalRec) => !r.memberId && !!r.invite && !!r.name && ["new", "again"].includes(connectStage(r.invite, Date.now()));
/** Writing your own note before the invite (the button itself sends on one tap): under their card, for someone not on Merlin yet. */
function OwnNote({ r, reload }: { r: FractionalRec; reload: () => Promise<void> }) {
  const me = useApp().me;
  const [write, setWrite] = useState(false);
  if (!r.invite || !r.name) return null;
  return (
    <>
      <button type="button" className="m-btn m-btn-secondary" onClick={() => setWrite(true)} data-own-note>
        Write your own note
      </button>
      {write && <ConnectWrite p={{ who: `r:${r.id}`, name: r.name, fn: r.fn, path: r.invite.path, at: r.invite.at, n: r.invite.n, connected: r.invite.connected, reach: r.invite.reach }} me={me.name} onClose={() => setWrite(false)} onDone={() => void reload()} />}
    </>
  );
}

/** The one button: Message (on Merlin), Invite or See who (not on Merlin), else See card. Never a row with no button. */
function PersonAction({ r, reload, onOpen, label, cls = "m-btn m-btn-secondary" }: { r: FractionalRec; reload: () => Promise<void>; onOpen: () => void; label?: string; cls?: string }) {
  if (r.memberId) return <ConnectButton member={{ id: r.memberId, first: firstOf(r) }} conversationId={r.conversationId} label={label ?? <Message first={firstOf(r)} />} className={cls} shared={sharedOf(r)} />;
  if ((r.locked && !r.onMerlin) || (r.invite && r.name)) return <RowAction r={r} reload={reload} wide />;
  return (
    <button type="button" className={cls} onClick={onOpen}>
      See card
    </button>
  );
}
const Message = ({ first }: { first: string }) => (
  <span>
    Message<span className="w-sr"> {first}</span>
  </span>
);

/** A fractional who can open a door: where, the way in, and the message. */
function DoorCard({ d, first, onOpen, reload }: { d: Door; first: boolean; onOpen: () => void; reload: () => Promise<void> }) {
  const c = useApp();
  const i = c.byId.get(d.co) ?? null;
  const locked = !i || (i.c.hidden && !i.c.shownName);
  const f = firstOf(d.r);
  return (
    <section className={`cmx-card cmx-door${first ? " first" : ""}`} data-door={d.kind} data-door-who={d.r.id} data-door-co={d.co} data-door-now={d.now ? "1" : "0"}>
      <span className={`cmx-tab${d.kind === "hiring" ? " gold" : ""}`}>{d.kind === "target" ? "Your target" : "Hiring now"}</span>
      <h2 className="cmx-h3">
        <button type="button" className="cmx-open" onClick={onOpen} aria-haspopup="dialog">
          {doorLine(f, locked ? null : coName(i), d.now)}
        </button>
      </h2>
      <Chain who={{ name: nameOf(d.r), first: f, id: d.r.memberId ?? d.r.id, pic: d.r.pic }} title={shortTitle(leadTitle(d.r))} company={locked ? "Locked company" : coName(i)} i={i} id={d.co} />
      <div className="cmx-go">
        <PersonAction r={d.r} reload={reload} onOpen={onOpen} label={`Message ${f}`} cls={`m-btn ${first ? "m-btn-primary" : "m-btn-secondary"}`} />
      </div>
    </section>
  );
}

/** The seat a row names: one there now first, at a company the member can see. */
function seatSaid(r: FractionalRec, byId: ReturnType<typeof useApp>["byId"]): string | null {
  for (const now of [true, false])
    for (const s of r.seats) {
      if (s.now !== now || !s.co) continue;
      const i = byId.get(s.co);
      if (i && !i.c.hidden) return seatWords(i.c.name, now);
    }
  return null;
}
const HELD = ["cards"] as const;
const NOT_HELD: readonly string[] = [];
/** Rows on the first screen of the new table, before "See more" (new/FractionalsTable.tsx). */
export const FIRST_ROWS = 9;
/** Kept in this browser: how many cards the member had last time. None: no place is held. */
const CARDS_KEY = "m-fx-cards";
const cardsLast = (): number | null => {
  try {
    const n = window.localStorage.getItem(CARDS_KEY);
    return n && /^\d$/.test(n) ? Number(n) : null;
  } catch {
    return null;
  }
};
const saveCards = (n: number) => {
  try {
    window.localStorage.setItem(CARDS_KEY, String(n));
  } catch {}
};

function Row({ r, same, known: knownNow, knownFirst, still, muted, onOpen, reload, act }: { r: FractionalRec; /** On a phone the label has a line of its own: a row on screen gets none it did not have. */ still?: boolean; same: boolean; known: boolean; knownFirst?: boolean; muted: boolean; onOpen: () => void; reload: () => Promise<void>; act?: ReactNode }) {
  const c = useApp();
  const said = seatSaid(r, c.byId);
  const known = knownNow && !(still && !same && (r.onMerlin || !r.invite));
  const pill = muted ? { t: "Muted" } : knownFirst && known ? { t: "In your contacts" } : same && r.onMerlin ? { t: "Your kind of client", on: true } : known ? { t: "In your contacts" } : !r.onMerlin && r.invite ? { t: "Not on Merlin yet" } : same ? { t: "Same clients", on: true } : null;
  return (
    <li data-fx-card={r.id}>
      <Av name={r.locked ? "?" : nameOf(r)} s={44} id={r.memberId ?? r.id} pic={r.pic} hid={r.locked} />
      <div className="cmx-who">
        <button type="button" className="cmx-open" onClick={onOpen} aria-haspopup="dialog">
          {nameOf(r)}
        </button>
        <span>{[leadTitle(r), said].filter(Boolean).join(" · ")}</span>
      </div>
      {pill ? <span className={`cmx-pill${pill.on ? "" : " off"}`}>{pill.t}</span> : <span className="cmx-nopill" />}
      <div className="cmx-go">
        {act ?? <PersonAction r={r} reload={reload} onOpen={onOpen} />}
      </div>
    </li>
  );
}

/* ---------------- Connected ---------------- */

/**
 * Who the member is connected with, each with the reason it came about (lib/peers.ts connectedOf). A request to connect
 * waits on top until they answer it; one they sent waits under the list. Someone who said Not now reads the same as
 * someone who hasn't answered: nothing here tells the two apart.
 */
function Connected({ peers, failed, q, openMember, reload, shown, titleOf }: { shown: string[]; titleOf: (p: ConnectedPerson) => string; peers: Peers; failed: boolean; q: string; openMember: (id: string) => void; reload: () => Promise<void> }) {
  const { busy, run } = useConnect(reload);
  if (!peers) return failed ? <Failed what="Your connections" retry={() => window.location.reload()} /> : <CpWait line="Loading your connections" />;
  const all = peers.connected ?? [];
  // Asked just now from People to connect with: that row says so already.
  const asked = (peers.asked ?? []).filter((p) => !shown.includes(p.id));
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (p: ConnectedPerson) => {
    const has = `${p.name} ${p.title} ${p.fn ?? ""}`.toLowerCase().split(/[\s,.()/&-]+/);
    return words.every((w) => has.some((h) => h.startsWith(w)));
  };
  const list = all.filter(hit);
  const person = (p: ConnectedPerson, name: string, sub: ReactNode, end: ReactNode) => (
    <li key={p.id} data-connected={p.id}>
      <Av name={p.name} s={44} id={p.id} pic={p.pic} />
      <div className="cmx-who">
        <button type="button" className="cmx-open" onClick={() => openMember(p.id)} aria-haspopup="dialog">
          {name}
        </button>
        <span>{sub}</span>
      </div>
      {end}
    </li>
  );
  return (
    <div className="cmx-conn">
      {!!peers.asks?.length && (
        <section className="cmx-sec" aria-label="Needs your answer" data-conn="asks">
          <span className="cmx-tab gold">Needs your answer</span>
          <ul className="cmx-list conn">
            {peers.asks.map((p, i) =>
              person(
                p,
                `${p.first} wants to connect`,
                titleOf(p),
                <div className="two">
                  <button type="button" className={`m-btn ${i ? "m-btn-secondary" : "m-btn-primary"}`} disabled={busy === p.id} onClick={() => void run(p.id, p.first, true)}>
                    Connect<span className="w-sr"> with {p.first}</span>
                  </button>
                  <button type="button" className="m-btn m-btn-ghost" disabled={busy === p.id} onClick={() => void run(p.id, p.first, false)}>
                    Not now
                  </button>
                </div>,
              ),
            )}
          </ul>
        </section>
      )}
      {all.length > 0 && (
        <section className="cmx-sec" aria-label="Connected" data-conn="connected">
          <span className="cmx-tab">Connected</span>
          {list.length ? (
            <ul className="cmx-list conn">
              {list.map((p) =>
                person(
                  p,
                  p.name,
                  <>
                    {titleOf(p)}
                    {titleOf(p) && <i className="cmx-dot"> · </i>}
                    <span className="cmx-why">{connectedLine(p.why, p.first)}</span>
                  </>,
                  <div className="cmx-go">
                    <ConnectButton member={{ id: p.id, first: p.first }} conversationId={p.conversationId} label={<Message first={p.first} />} className="m-btn m-btn-secondary" />
                  </div>,
                ),
              )}
            </ul>
          ) : (
            <p className="cmx-mut">Nobody you&apos;re connected with matches &quot;{q.trim()}&quot;.</p>
          )}
        </section>
      )}
      {asked.length > 0 && (
        <section className="cmx-sec" aria-label="Waiting" data-conn="waiting">
          <span className="cmx-tab">Waiting</span>
          <ul className="cmx-list conn">{asked.map((p) => person(p, `Waiting for ${p.first}`, titleOf(p), <span className="cmx-sent">Request sent</span>))}</ul>
        </section>
      )}
    </div>
  );
}
