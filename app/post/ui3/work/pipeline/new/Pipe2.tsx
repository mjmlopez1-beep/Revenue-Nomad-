"use client";

/**
 * Pipeline, part 1 (RN_PIPE2, the screens approved on Dec 24, 2026): Today, Board and one deal's own page, phone first.
 *
 *   A phone      three tabs (Money only with its own switch) and "+ Add". A deal, or a question about it, takes the whole page
 *                with its way back at the top.
 *   A computer   what is due over the five stages, in one page. A deal and its questions open in a panel at the right.
 *
 * This file holds what is open and what each tap does (host.tsx): the deals and what is due come from lib/pipeToday.ts, every
 * change goes through tapDeal (pipelineStore.ts), and a note is written in the sheets the rest of the app uses.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { closedOf, dayReader, movedCards, notStarted, todayCards, todayHead, type Ctx } from "@/lib/pipeToday";
import { localDay, localMinutes } from "@/lib/localDay";
import { OPEN_STAGES, STAGE_WORDS, isOpen, type PipelineRec, type PipelineView } from "@/lib/pipeline";
import { justCameBack } from "../../../../../ui/layer";
import { useToast } from "../../../../../ui/shared";
import onDemand from "../../../../onDemand";
import { useLayer, useUi } from "../../../../ui";
import { openConversation } from "../../../../Messages";
import { useApp } from "../../../../shell/pages";
import { usePlans } from "../../../../network/useWays";
import { AddDeal, AddFromList } from "../../../../pipeline/AddDeal";
import { PassButton } from "../../../../PeerSheets";
import { loadPipeline, tapDeal } from "../../../../pipelineStore";
import { DEAL_FOCUS_EVENT, doneDealFocus, donePipelineFilter, peekDealFocus, peekPipelineFilter } from "../../../dealFocus";
import { openDealPaper } from "../../../dealPaper";
import { RECORDS_MAX, useRecord, useRecords } from "../../../recordStore";
import { WorkMain } from "../../parts";
import { BackKeeper, SidePage, Tabs, headline, whenSettled, type TabKey } from "./kit";
import { hasDraft } from "./drafts";
import { HostCtx, lockedOf, nameOf, titleIn, type Host, type Pg, type Sh } from "./host";
import { MoneyTab, type MoneyTabProps } from "./moneySlot";
import { FirstDeal, TaskList, listWords } from "./Today";
import { Closed, FindBox, Found, PhoneBoard, WideBoard, type BoardTab } from "./Board";
import { DealPage } from "./Deal";
import { CallPage, HoldPage, IntrosPage, LosePage, MeetPage, PersonPage, PickPage, RemindPage } from "./Ask";
import { SheetHost } from "./Sheets";
import { Deals } from "../bi/Deals";
import { useFirstVisit } from "../bi/first";
import { passOpening, useHeld } from "../start/begin";
import { Hill, StartWide } from "../start/slot";
import { setupUnseen } from "../../money/bi/aimStore";
import { nowAt, onHalf, takeClient, takeHalf, askHalf } from "./tabAt";
import { cameBack } from "../../../../gdrive/store";
import "./pipe2.css";
import "../bi/bi.css";

const WonSheet = onDemand((loading) => dynamic(() => import("../../../../WonSheet").then((m) => m.WonSheet), { ssr: false, loading }));
const FollowUpSheet = onDemand((loading) => dynamic(() => import("../../../../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false, loading }));
const NextStepSheet = onDemand((loading) => dynamic(() => import("../../../NextStepSheet").then((m) => m.NextStepSheet), { ssr: false, loading }));
const CompanyNoteSheet = onDemand((loading) => dynamic(() => import("../../../CompanyPeople").then((m) => m.CompanyNoteSheet), { ssr: false, loading }));

/** A sheet of the rest of the app over this page: the win's terms, a follow-up, a first note, a referral. */
type Over = { k: "won" | "write" | "first" | "again"; id: string } | { k: "pass"; company: string };

/** What was open when the member left for a company's page: there again when Back brings them here, and only then. */
interface Kept {
  tab: TabKey;
  stage: BoardTab | null;
  stack: Pg[];
  all: boolean;
  each: string[] | null;
}
let kept: Kept | null = null;

/** The member's own day, and the minutes gone by on their clock. Both turn while the page is open, and are read again when they come back to it. */
function useToday(): { today: string; min: number } {
  const [today, setToday] = useState(() => localDay());
  const [min, setMin] = useState(() => localMinutes());
  useEffect(() => {
    const look = () => (setToday(localDay()), setMin(localMinutes()));
    const t = setInterval(look, 60_000);
    const seen = () => {
      if (document.visibilityState !== "visible") return;
      look();
      void loadPipeline();
    };
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);
  return { today, min };
}

/** A card that is done goes away with the button that was tapped: focus goes to the headline, which says what is left. */
const STEADY_MS = 80;
const steady = () => {
  const a = document.activeElement;
  if (!a || a === document.body) headline()?.focus({ preventScroll: true });
};

const samePage = (a: Pg, b: Pg) => a.k === b.k && ("id" in a ? a.id : "") === ("id" in b ? b.id : "");
const withClosed = (deals: readonly PipelineRec[]) => new Map(deals.filter((r) => isOpen(r.stage) || r.stage === "won").map((r) => [r.company, STAGE_WORDS[r.stage]]));

export function Pipe2({ view }: { view: PipelineView }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const plans = usePlans();
  const { today, min } = useToday();
  const { phone, byId } = c;
  const deals = view.entries;
  const money = !!view.money && !!MoneyTab;

  const [was] = useState(() => (justCameBack() ? kept : null));
  const [tab, setTabKey] = useState<TabKey>(was?.tab ?? "today");
  const [stage, setStage] = useState<BoardTab | null>(was?.stage ?? null);
  const [stack, setStack] = useState<Pg[]>(was?.stack ?? []);
  const [sheet, setSheet] = useState<Sh | null>(null);
  const [side, setSide] = useState<"add" | "list" | null>(null);
  /** Asked for from Money: a deal there is a proposal. */
  const [toPropose, setToPropose] = useState(false);
  const [over, setOver] = useState<Over | null>(null);
  const [all, setAll] = useState(was?.all ?? false);
  /** "Go one by one": the deals that moved together, answered one at a time in the shared card's place. */
  const [each, setEach] = useState<string[] | null>(was?.each ?? null);
  const [q, setQ] = useState("");
  const [moneyAt, setMoneyAt] = useState<MoneyTabProps["at"]>(undefined);
  // RN_PIPE_START: Deals begins on its designed page, and on nothing else until something there is tapped (../start/begin.ts).
  const hill = useHeld(!!view.start?.deals, deals.length > 0 && !side && !sheet && !over);
  useEffect(() => {
    kept = { tab, stage, stack, all, each };
  }, [tab, stage, stack, all, each]);

  /* ---------- what every screen reads ---------- */
  const ids = useMemo(() => {
    const open = deals.filter((r) => isOpen(r.stage) && r.name !== null);
    return [...open.filter(notStarted), ...open.filter((r) => !notStarted(r))].map((r) => r.company).slice(0, RECORDS_MAX);
  }, [deals]);
  const recs = useRecords(ids);
  const day = useMemo(() => dayReader(), []);
  const x = useMemo<Ctx>(() => {
    const via = new Set((plans ?? []).filter((p) => !p.done).map((p) => p.company));
    return { today, min, day, money, locked: (co) => lockedOf({ byId }, co), way: (co) => recs.get(co)?.wayIn.button ?? null, warm: (co) => via.has(co) || ["know", "intro"].includes(recs.get(co)?.wayIn.kind ?? "") };
  }, [today, min, day, recs, plans, money, byId]);
  const { cards, of } = useMemo(() => {
    const list = todayCards(deals, x);
    const left = each ? movedCards(deals, x).filter((k) => each.includes(k.rec!.id)) : [];
    if (!each || !left.length) return { cards: list, of: null };
    const one = left[0];
    return { cards: list.map((k) => (k.step === "group" ? one : k)), of: { key: one.key, t: `${each.length - left.length + 1} of ${each.length}` } };
  }, [deals, x, each]);
  // A deal taken off on another device while something typed about it is still open: the words stay up, and Save says so.
  const before = useRef(new Map<string, PipelineRec>());
  useEffect(() => {
    before.current = new Map(deals.map((r) => [r.id, r]));
  }, [deals]);
  const [gone, setGone] = useState<ReadonlyMap<string, PipelineRec>>(new Map());
  useLayoutEffect(() => {
    const now = new Set(deals.map((r) => r.id));
    const lost = [...before.current].filter(([id]) => !now.has(id) && hasDraft(id));
    if (lost.length) setGone((g) => new Map([...g, ...lost]));
  }, [deals]);
  const deal = (id: string) => deals.find((r) => r.id === id) ?? (hasDraft(id) ? gone.get(id) : undefined);

  /* ---------- what is open ---------- */
  // A page or a sheet whose deal is gone (undone, removed in another tab) closes.
  const pages = stack.filter((p) => !("id" in p) || !!deal(p.id));
  const up = sheet && "id" in sheet && !deal(sheet.id) ? null : sheet;
  const top = pages[pages.length - 1] as Pg | undefined;
  const opened = pages.length > 0 || !!up;
  const openedRef = useRef(opened);
  useLayoutEffect(() => {
    openedRef.current = opened;
  });
  // The next overlay of the app waits for this page's own to be off the browser's history.
  const later = (run: () => void) => setTimeout(() => (openedRef.current ? run() : whenSettled(run)), 0);
  const listAt = useRef(0);
  const go = (p: Pg) => {
    setSheet(null);
    if (!pages.length) listAt.current = window.scrollY;
    setStack((s) => [...s.filter((v) => !samePage(v, p)), p]);
  };
  const step = () => setStack((s) => s.slice(0, -1));
  const shut = () => (setSheet(null), setStack([]));
  const setTab = (k: TabKey) => {
    setTabKey(k);
    // Money's own code can still be on its way: a tap on Money never takes off what it was going to open at, and a first visit starts with set-up.
    setMoneyAt((at) => (k !== "money" ? undefined : (at ?? (view.bi && !view.start && setupUnseen() ? { setup: true } : undefined))));
    // On a computer the page's own column scrolls, on a phone the window does.
    document.getElementById("tp-page")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  };

  /* ---------- RN_BI: Deals and Money are two lines under Pipeline in the menu, and a first visit starts with an example ---------- */
  const bi = !!view.bi;
  const setup = () => (setTabKey("money"), setMoneyAt({ setup: true }));
  // Back from Google Drive (RN_GDRIVE), wherever it was tapped: Money opens on what was picked.
  const files = useRef<boolean | null>(null);
  if (files.current === null && typeof window !== "undefined") files.current = !!c.me.gdrive && cameBack("pipeline");
  useEffect(() => {
    if (!files.current || !money) return;
    files.current = false;
    setTabKey("money");
    setMoneyAt({ setup: true, files: true });
  }, [money]);
  // A deal already in play is what the member came for: Pipeline opens on it, and "Set up" waits on Deals.
  const waits = useFirstVisit(bi && money && !view.start, () => !deals.some((r) => isOpen(r.stage)) && !stack.length && !sheet && !side && !over && !moneyAt && !files.current && !peekDealFocus() && setup());
  useEffect(() => {
    const look = () => {
      const k = takeHalf();
      if (k) shut(), setQ(""), setTab(k === "money" && money ? "money" : "today");
      const client = takeClient();
      if (client && money) setMoneyAt({ client });
    };
    look();
    return onHalf(look);
  }, [bi, money]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (bi) nowAt(tab === "money" && money ? "money" : "deals");
  }, [bi, tab, money]);
  useEffect(() => () => nowAt(null), []);

  // A phone's page starts at its top; the list comes back where it was, with focus on the deal it was opened from.
  const topKey = top ? `${top.k}:${"id" in top ? top.id : ""}` : null;
  const last = useRef<{ key: string | null; id: string | null }>({ key: null, id: null });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { key: topKey, id: top && "id" in top ? top.id : (before.id ?? null) };
    if (!phone || before.key === topKey) return;
    // `void`: a new Chrome's scrollTo answers a promise, which an effect would run as its clean-up.
    if (topKey) return void window.scrollTo(0, 0);
    window.scrollTo(0, listAt.current);
    const from = before.id ? document.querySelector<HTMLElement>(`[data-deal="${CSS.escape(before.id)}"]`) : null;
    (from ?? document.querySelector<HTMLElement>("[data-tab-h]"))?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topKey, phone]);

  // A deal asked for by name from another page (Home's "Follow up", the company page): its own page opens.
  useEffect(() => {
    const on = () => {
      const id = peekDealFocus();
      if (!id) return;
      doneDealFocus();
      if (view.entries.some((r) => r.id === id)) setStack([{ k: "deal", id }]);
    };
    on();
    window.addEventListener(DEAL_FOCUS_EVENT, on);
    return () => window.removeEventListener(DEAL_FOCUS_EVENT, on);
  }, [view]);
  useEffect(() => {
    const f = peekPipelineFilter();
    donePipelineFilter();
    if (f === "intros") setStack([{ k: "intros" }]);
    else if (f === "late") setAll(true);
  }, []);
  // A company just added: its deal's page, once the panel it was added in is off the history.
  const fresh = useRef<string | null>(null);
  useEffect(() => {
    if (!fresh.current || side) return;
    const r = deals.find((v) => v.company === fresh.current && isOpen(v.stage));
    if (!r) return;
    fresh.current = null;
    go({ k: "deal", id: r.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, side]);

  /* ---------- what a tap does ---------- */
  const going = useRef(new Set<string>());
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const [saving, setSaving] = useState<readonly string[]>([]);
  // One after the other, in the order they were tapped; the same button twice is once.
  const act: Host["act"] = async (a, o = {}) => {
    const key = o.key ?? a.type;
    // A stage shows at once and saves behind it, the last one picked wins (pipelineStore.ts): nothing waits for it.
    if (a.type === "pipeline.move") {
      const mine = tapDeal(toast, a, o.quiet, o.undone);
      line.current = Promise.allSettled([line.current, mine]);
      return mine;
    }
    if (going.current.has(key)) return { ok: false, message: "" };
    going.current.add(key);
    setSaving([...going.current]);
    const from = document.activeElement as HTMLElement | null;
    const mine = line.current.then(() => tapDeal(toast, a, o.quiet, o.undone));
    line.current = mine.catch(() => {});
    try {
      return await mine;
    } finally {
      going.current.delete(key);
      setSaving([...going.current]);
      // The button that was tapped is there again (it was refused, or its card stays): it has the focus it lost while it waited.
      setTimeout(() => (document.activeElement === document.body && from?.isConnected ? from.focus({ preventScroll: true }) : undefined, steady()), STEADY_MS);
    }
  };
  const propose: Host["propose"] = async (r, quiet) => {
    const { id } = r;
    const shut = () => setSheet((s) => (s?.k === "terms" && s.id === id ? null : s));
    const mine = act({ type: "pipeline.move", id, stage: "proposal", from: r.stage }, { key: id, quiet, undone: shut });
    // Its terms are asked at once: saving them waits its turn behind the move (`line`).
    setSheet({ k: "terms", id });
    const done = await mine;
    if (!done.ok) shut();
    return done;
  };
  const openCo = async (r: PipelineRec) => {
    if (r.name !== null) return c.openCompany(r.company);
    if (await ui.unlock({ entity: "company", id: r.company, field: "identity" })) void loadPipeline(true);
  };
  const first = (r: PipelineRec) => {
    if (r.name === null) return void openCo(r);
    later(() => setOver({ k: isOpen(r.stage) ? "first" : "again", id: r.id }));
  };
  const write = (r: PipelineRec) => {
    const out = isOpen(r.stage) ? r.stage !== "reach" || r.intro?.status === "asked" : r.stage === "quiet";
    if (r.name === null || !out) return first(r);
    later(() => setOver({ k: "write", id: r.id }));
  };
  const won = (id: string) => {
    if (money && deal(id)?.stage !== "won") return shut(), setTabKey("money"), setMoneyAt({ signed: id });
    later(() => setOver({ k: "won", id }));
  };
  const tap: Host["tap"] = (what, r, o = {}) => {
    const key = o.key ?? what;
    if (what === "pick") return go({ k: "pick" });
    if (what === "clear") return setSheet({ k: "clear" });
    if (what === "each") return setEach((o.recs ?? []).map((d) => d.id));
    if (what === "keep") return void act({ type: "pipeline.keep", ids: (o.recs ?? (r ? [r] : [])).map((d) => d.id) }, { key });
    if (!r) return;
    const { id } = r;
    switch (what) {
      case "write":
        return write(r);
      case "first":
        return first(r);
      case "read":
        return r.intro?.conversation ? openConversation(c.openPage, r.intro.conversation) : write(r);
      case "open":
        return void openCo(r);
      case "deal":
        return go({ k: "deal", id });
      case "log":
        return go({ k: "call", id });
      case "meet":
        return go({ k: "meet", id });
      case "paper":
        return r.paper && openDealPaper(c, r.paper);
      case "signed":
        return setSheet({ k: "signed", id });
      case "month":
        return setSheet({ k: "month", id });
      case "lose":
        return go({ k: "lose", id });
      case "day":
        return go({ k: "remind", id });
      case "backday":
        return go({ k: "hold", id });
      case "replied":
        return void act({ type: "pipeline.move", id, stage: "replied", from: r.stage }, { key });
      case "reopen":
        return void act({ type: "pipeline.reopen", id, from: r.stage }, { key });
      case "win":
        return won(id);
    }
  };
  const did: Host["did"] = (what, r, o = {}) => {
    const key = o.key ?? what;
    if (what === "list") return setSheet({ k: "wrote" });
    if (what === "keep") return tap("keep", r, { ...o, key });
    if (!r) return;
    const { id } = r;
    if (what === "call") return go({ k: "call", id });
    if (what === "terms") return r.stage === "proposal" ? setSheet({ k: "terms", id }) : void propose(r);
    if (what === "wrote") return void act({ type: "pipeline.wrote", ids: [id] }, { key });
    // Both have signed then: it is a win, and the one thing left is when work starts.
    if (what === "sign") return tap("signed", r);
    // On an introducer's answer: which one, so a newer one is never taken for read.
    const event = what === "step" && r.intro?.repliedAt && !r.intro.back ? { event: r.intro.repliedAt } : {};
    void act({ type: "pipeline.did", id, what, sig: r.sig ?? "", ...event }, { key });
  };
  const host: Host = {
    c,
    view,
    deals,
    x,
    phone,
    money,
    busy: (key) => saving.includes(key),
    deal,
    go,
    swap: (p) => setStack((s) => [...s.slice(0, -1), p]),
    step,
    shut,
    sheet: setSheet,
    act,
    propose,
    tap,
    did,
    write,
    won,
    pass: (company) => void later(() => setOver({ k: "pass", company })),
    add: () => (view.start?.deals && passOpening("deals"), void later(() => (setToPropose(false), setSide("add")))),
    list: () => void later(() => setSide("list")),
    head: (co) => ((w) => (w && w.kind !== "find" ? w.head : null))(recs.get(co)?.wayIn),
  };

  /* ---------- the page ---------- */
  const under = pages[pages.length - 2];
  const underDeal = under?.k === "deal" ? deal(under.id) : undefined;
  const page = top && (
    <div key={topKey}>
      <PageOf p={top} back={underDeal ? titleIn(x, underDeal) : phone ? "Pipeline" : null} onBack={step} deal={deal} />
    </div>
  );
  const closed = closedOf(deals, x);
  const none = deals.length === 0;
  const board: BoardTab = stage ?? OPEN_STAGES.find((k) => deals.some((r) => r.stage === k)) ?? "reach";
  const tabs = <Tabs on={tab} set={setTab} money={money} onAdd={host.add} />;
  const moneyTab = (bar: React.ReactNode) =>
    MoneyTab && (
      <MoneyTab
        tabs={bar}
        toBoard={() => setTab("board")}
        openDeal={(id, at) => {
          setStack(at === "lost" ? [{ k: "deal", id }, { k: "lose", id }] : [{ k: "deal", id }]);
          if (at === "month") setSheet({ k: "month", id });
          if (at === "price") setSheet({ k: "terms", id });
          const r = deal(id);
          if (at === "followUp" && r) write(r);
        }}
        addDeal={() => void later(() => (setToPropose(true), setSide("add")))}
        at={moneyAt}
        toDeals={() => setTab("today")}
      />
    );
  /** RN_BI: Deals and Money, where the menu is folded to its icons. */
  const halves = bi && money && (
    <nav className="bi-halves" aria-label="Pipeline">
      {(["deals", "money"] as const).map((k) => (
        <button key={k} type="button" aria-current={(tab === "money") === (k === "money") ? "page" : undefined} onClick={() => askHalf(k)}>
          {k === "deals" ? "Deals" : "Money"}
        </button>
      ))}
    </nav>
  );
  const intros = view.intros.length;
  const introsLink = intros > 0 && (
    <button type="button" className="pn-link" data-intros onClick={() => go({ k: "intros" })}>
      See your intros
    </button>
  );
  const listTitle = none ? listWords({ c }) : "Add a deal";
  /** Two ways to add one, in the same panel. */
  const ways = (
    <div className="pl2-radios" role="group" aria-label="How to add">
      {(["add", "list"] as const).map((k) => (
        <button key={k} type="button" className={side === k ? "on" : ""} aria-pressed={side === k} onClick={() => setSide(k)}>
          {k === "add" ? "Add company" : none ? listTitle : "Pick from your list"}
        </button>
      ))}
    </div>
  );
  // Nothing is due, and the one designed action stands under it: the headline never says there is nothing to do.
  const head = none ? "See your next step every day." : !cards.length && view.start?.act ? "Here's your next step." : todayHead(cards.length);

  return (
    <HostCtx.Provider value={host}>
      <WorkMain group="Work" {...(bi && money && tab === "money" ? { title: "Money", crumbs: [{ label: "Pipeline" }] } : { title: "Pipeline" })}>
        <div className={`pn${phone ? " is-phone" : ""}${bi ? " bi" : ""}`}>
          {phone ? (
            <>
              {/* The list stays drawn while a page is open over it, so it is where the member left it. */}
              <div hidden={!!top}>
                {tab === "money" && money ? (
                  moneyTab(tabs)
                ) : (
                  <>
                    {tabs}
                    {hill ? (
                      <Hill />
                    ) : tab === "today" ? (
                      <>
                        <h1 className="pn-h1" data-tab-h tabIndex={-1}>
                          {none && view.start ? "Your deals" : head}
                        </h1>
                        <StartWide more />
                        {none ? !view.start && <FirstDeal /> : <TaskList cards={view.start?.act?.id ? cards.filter((k) => k.rec?.id !== view.start!.act!.id) : cards} of={of} all={all} onAll={setAll} />}
                      </>
                    ) : (
                      <>
                        <h1 className="w-sr" data-tab-h tabIndex={-1}>
                          Your deals
                        </h1>
                        <PhoneBoard on={board} set={setStage} q={q} setQ={setQ} intros={introsLink} />
                      </>
                    )}
                  </>
                )}
              </div>
              {page}
            </>
          ) : tab === "money" && money && bi ? (
            moneyTab(halves)
          ) : tab === "money" && money ? (
            moneyTab(
              <button type="button" className="pn-back" onClick={() => setTab("today")}>
                <span aria-hidden="true">‹</span> Pipeline
              </button>,
            )
          ) : bi ? (
            <>
              {halves}
              {hill ? <Hill /> : <Deals q={q} setQ={setQ} intros={introsLink} extra={waits && <button type="button" className="bi-btn" onClick={setup}>Set up</button>} toMoney={(client) => (setTab("money"), client && setMoneyAt({ client }))} />}
            </>
          ) : (
            <>
              <div className="pn-top">
                <h1 className="pn-h1" data-tab-h tabIndex={-1}>
                  {board === "closed" && !q.trim() ? (closed.n === 1 ? "1 closed deal." : `${closed.n.toLocaleString("en-US")} closed deals.`) : head}
                </h1>
                {/* Before the first deal there is nothing to find or close, and Money is there all the same. */}
                <div className="pn-tools" data-n={none ? 1 : money ? 4 : 3} hidden={none && !money}>
                  {!none && (
                    <>
                      <FindBox q={q} set={setQ} />
                      <button type="button" className="m-btn m-btn-secondary pn-shut" onClick={() => (setQ(""), setStage(board === "closed" && !q.trim() ? null : "closed"))}>
                        {board === "closed" && !q.trim() ? "Back to board" : `Closed ${closed.n}`}
                      </button>
                    </>
                  )}
                  {money && (
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => setTab("money")}>
                      Money
                    </button>
                  )}
                  {!none && (
                    <button type="button" className="m-btn m-btn-primary" onClick={host.add}>
                      + Add a deal
                    </button>
                  )}
                </div>
              </div>
              {q.trim() ? (
                <Found q={q} />
              ) : board === "closed" ? (
                <Closed />
              ) : (
                <>
                  {none ? <FirstDeal /> : <TaskList grid cards={cards} of={of} all={all} onAll={setAll} />}
                  <WideBoard intros={introsLink} />
                </>
              )}
            </>
          )}
          {!phone && top && (
            <SidePage label={labelOf(top, deal)} at={topKey!} low={top.k === "deal" || !!underDeal} onStep={step} onClose={shut} restore={() => (last.current.id ? document.querySelector<HTMLElement>(`[data-deal="${CSS.escape(last.current.id)}"]`) : null)}>
              {page}
            </SidePage>
          )}
          {up && <SheetHost s={up} />}
          {opened && <BackKeeper onBack={() => (up ? setSheet(null) : step())} />}
        </div>
        {/* The app's own panels and sheets keep their own looks: outside .pn. */}
        {side && (
          <AddPanel label={side === "add" ? "Add a deal" : listTitle} onClose={() => setSide(null)}>
            {side === "add" ? (
              <AddDeal
                top={ways}
                start={toPropose ? "proposal" : undefined}
                today={host.x.today}
                stageAt={withClosed(deals)}
                onClose={() => setSide(null)}
                onAdded={(company) => {
                  // From Money the member goes on where they were: the deal is in the list there.
                  if (!toPropose) fresh.current = company;
                  setSide(null);
                }}
                said={
                  toPropose
                    ? (message, name, r) => {
                        // Money counts a deal from Proposal on: one that is anywhere else says where, with the way to it.
                        const there = r && !(r.stage === "proposal" && message.startsWith("Added"));
                        toast(there ? `The deal with ${name} is at ${STAGE_WORDS[r.stage]}.` : message, false, there ? { ms: 9000, action: { label: "Open the deal", onClick: () => host.go({ k: "deal", id: r.id }) } } : undefined);
                      }
                    : undefined
                }
              />
            ) : (
              <AddFromList first={none} title={listTitle} top={!none && ways} inPipeline={new Set(withClosed(deals).keys())} onClose={() => setSide(null)} onAdded={() => {}} />
            )}
          </AddPanel>
        )}
        {over && <OverSheet o={over} deal={deal} view={view} onClose={() => setOver(null)} />}
      </WorkMain>
    </HostCtx.Provider>
  );
}

const LABELS: Record<Exclude<Pg["k"], "deal">, string> = { lose: "Close the deal", hold: "Put on hold", remind: "Set a reminder", call: "Log a call", meet: "Set a call", person: "Add a person", pick: "Your first notes", intros: "Your intros" };
const labelOf = (p: Pg, deal: (id: string) => PipelineRec | undefined): string => (p.k === "deal" ? `Deal with ${((r) => (r ? nameOf(r) : "this company"))(deal(p.id))}` : LABELS[p.k]);

function PageOf({ p, back, onBack, deal }: { p: Pg; back: string | null; onBack: () => void; deal: (id: string) => PipelineRec | undefined }) {
  const o = { back, onBack };
  if (p.k === "pick") return <PickPage {...o} ids={p.ids} />;
  if (p.k === "intros") return <IntrosPage {...o} />;
  const r = deal(p.id);
  if (!r) return null;
  switch (p.k) {
    case "deal":
      return <DealPage r={r} {...o} />;
    case "lose":
      return <LosePage r={r} why={p.why} {...o} />;
    case "hold":
      return <HoldPage r={r} {...o} />;
    case "remind":
      return <RemindPage r={r} {...o} />;
    case "call":
      return <CallPage r={r} {...o} />;
    case "meet":
      return <MeetPage r={r} next={p.next} {...o} />;
    case "person":
      return <PersonPage r={r} who={p.who} {...o} />;
  }
}

/** The app's own sheets, opened over this page. */
function OverSheet({ o, deal, view, onClose }: { o: Over; deal: (id: string) => PipelineRec | undefined; view: PipelineView; onClose: () => void }) {
  const c = useApp();
  const r = o.k === "pass" ? undefined : deal(o.id);
  const record = useRecord(o.k === "first" && r?.name ? r.company : null);
  if (o.k === "pass") return <PassButton company={o.company} from="deal" open onClose={onClose} />;
  if (!r) return null;
  if (o.k === "won") return <WonSheet rec={r} shuts onClose={onClose} />;
  if (o.k === "write") return <FollowUpSheet f={view.due.find((f) => f.id === r.id) ?? null} rec={r} me={c.me} onClose={onClose} />;
  if (o.k === "first") return <NextStepSheet id={r.company} rec={record} onClose={onClose} />;
  const i = c.byId.get(r.company);
  return i && !i.c.hidden ? <CompanyNoteSheet i={i} radar={null} onClose={onClose} /> : null;
}

/** Add a deal and Add from a list, in the app's own panel from the right. */
function AddPanel({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayer(ref, { onEscape: () => close.current(), tab: "trap", first: (root) => root.querySelector<HTMLElement>("[data-autofocus]") ?? root });
  return (
    <>
      <div className="w-drawer-scrim" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className="w-drawer wide w3-host pl3-side" role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </>
  );
}
