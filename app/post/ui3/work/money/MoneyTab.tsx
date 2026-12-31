"use client";

/**
 * Money, the third tab of the new Pipeline (RN_MONEY=1 on top of RN_PIPE2=1): what is committed, when it could drop, and what to
 * do about it. The member's own page, from their own session only.
 *
 * One screen shows at a time, on a stack: a phone's Back and the "‹ Money" link both take the top one off, and the screen under
 * it comes back where it was scrolled to. One entry on the browser's history serves the whole stack.
 */
import { cloneElement, isValidElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { backEntryIds, justCameBack, openBackEntry } from "../../../../ui/layer";
import { useToast } from "../../../../ui/shared";
import { tapDeal, usePipeline } from "../../../pipelineStore";
import { openCompanies, useAppMaybe } from "../../../shell/pages";
import { clientOf } from "../../dealState";
import { askFits } from "../../targetsMode";
import { plusDays } from "@/lib/money";
import type { PipelineRec } from "@/lib/pipeline";
import type { MoneyTabProps } from "../pipeline/new/moneySlot";
import { ClientPage, LaterSheet, MonthSheet } from "./Client";
import { Home, Moves, Outs } from "./Home";
import { MoProvider, left, useMo, type Mo, type Route } from "./nav";
import { B, Card, placeAt, placeNow, useWide, type Place } from "./parts";
import { Agreed, Each, Goal, Moved, Renewal, Won } from "./Plan";
import { Sow } from "./Sow";
import { Add, Ask, Pay, Terms, Ways } from "./Start";
import { AimPage, BiHome, BiOne, keepSide, nobodyYet } from "./bi/Home";
import { MoneyBegin } from "./bi/slot";
import { pass, useHeld } from "../pipeline/start/begin";
import { Earned } from "./bi/Earned";
import { Build } from "./bi/Build";
import { Drafts, Setup } from "./bi/Setup";
import { loadMoney, refusal, useAct, useMoney } from "./store";
import { Year } from "./Year";
import "./money.css";
import "./bi/bi.css";

/** Room for the schedule: a name, twelve months and a total side by side. Below it the phone's screens are shown. */
const WIDE = 834;

/** Where Back goes, in words: the name of the screen under this one. */
function nameOf(r: Route | undefined, name: (id: string) => string | undefined): string {
  switch (r?.k) {
    case "year":
      return "12 months";
    case "client":
      return name(r.id) ?? "Money";
    case "add":
    case "setup":
    case "drafts":
      return "Your clients";
    case "start":
      return "Add a client";
    case "moves":
    case "each":
      return "Moves";
    case "earned":
      return "Earned";
    case "outs":
      return r.id.startsWith("won:") ? "Won deals" : "Opt-outs";
    default:
      return "Money";
  }
}

type Low = { k: "later"; move: string } | { k: "month"; deal: string };

/**
 * The screen Pipeline asked for: a deal that was signed, one whose month passed, or a client. A deal its own sheet has just marked
 * as won is not asked about again: Money itself has its card, or the form asks for what the deal never said.
 */
function asked(at: MoneyTabProps["at"], deals: readonly PipelineRec[] | undefined): Route | null {
  if (at?.signed) {
    const r = deals?.find((x) => x.id === at.signed);
    if (r?.stage !== "won") return { k: "won", deal: at.signed };
    // A start with no length runs on. A project needs its last day, which a deal never says.
    const all = !r.once && (r.value || r.won?.monthly) && r.start;
    return all ? null : { k: "agreed", deal: at.signed, missing: true };
  }
  if (at?.setup) return { k: "setup", ...(at.files ? { files: true } : {}) };
  return at?.moved ? { k: "moved", deal: at.moved } : at?.client ? { k: "client", id: at.client } : null;
}
/** Each ask opens its screen once: coming back to the tab later opens Money itself. */
let opened: MoneyTabProps["at"];

export function MoneyTab({ tabs: bar, toBoard, openDeal, addDeal, at, toDeals }: MoneyTabProps) {
  const { page, failed } = useMoney();
  const act = useAct();
  const app = useAppMaybe();
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const wide = useWide(box, WIDE);
  const { view } = usePipeline();
  const bi = !!view?.bi;
  // Back from a company's page: Money as it was, with the same month or client open, as far down.
  const [was] = useState(() => (justCameBack() && left.at && left.stack.length ? { ...left } : null));
  const [stack, setStack] = useState<Route[]>(() => {
    if (was) return was.stack;
    keepSide(null);
    const first = at === opened ? null : asked(at, view?.entries);
    return [{ k: "home" }, ...(first ? [first] : [])];
  });
  const [low, setLow] = useState<Low | null>(null);
  useEffect(() => void (left.stack = stack), [stack]);
  const drawn = !!page && wide !== null;
  useEffect(() => {
    if (!drawn) return;
    left.at = null;
    if (!was?.at) return;
    // Once the page is drawn, and once more when the chart knows its height.
    const put = () => placeAt(was.at!);
    put();
    const t = setTimeout(put, 120);
    return () => clearTimeout(t);
  }, [drawn]); // eslint-disable-line react-hooks/exhaustive-deps
  // A company named here a moment ago is not in the member's list yet, so its page could not open: the list is read once more.
  // The same when a client was added or left: every page that suggests companies reads who their clients are.
  const looked = useRef(new Set<string>());
  useEffect(() => {
    if (!page || !app) return;
    const all = [...page.clients, ...page.past, ...page.needPay, ...page.proposals.deals, ...(page.uncounted?.deals ?? [])].map((c) => c.face.company);
    const news = all.filter((id): id is string => !!id && !app.byId.has(id));
    for (const c of page.clients) if (c.face.company && !clientOf(app.me, c.face.company)) news.push(`now ${c.face.company}`);
    for (const c of page.past) if (c.face.company && clientOf(app.me, c.face.company)?.money) news.push(`left ${c.face.company}`);
    for (const id of looked.current) if (!news.includes(id)) looked.current.delete(id);
    const out = news.filter((id) => !looked.current.has(id));
    if (!out.length) return;
    const t = setTimeout(() => {
      for (const id of out) looked.current.add(id);
      void app.refresh();
    }, 300);
    return () => clearTimeout(t);
  }, [page, app?.byId, app?.me]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = stack[stack.length - 1];
  // Their agreements are being read, or a list from Claude or ChatGPT is here: that is done, wherever it was tapped.
  const did = here.k === "sow" ? "upload" : here.k === "drafts" ? "build" : null;
  const ahead = !!did && !!view?.start?.ahead.includes(did);
  useEffect(() => void (did && ahead && pass(did)), [did, ahead]);

  /* ---- where each screen was scrolled to ---- */
  const scrolls = useRef<Place[]>([]);
  const step = useRef<"on" | "back" | null>(null);
  const go = useCallback((r: Route) => {
    scrolls.current.push(placeNow());
    step.current = "on";
    // "Something changed" is open once: Back to a client shows the client.
    setStack((s) => [...s.map((x) => (x.k === "client" && x.changed ? { k: x.k, id: x.id } : x)), r]);
  }, []);
  const back = useCallback(() => {
    step.current = "back";
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  }, []);
  const swap = useCallback((r: Route) => {
    step.current = "on";
    setStack((s) => [...s.slice(0, -1), r]);
  }, []);
  const home = useCallback(() => {
    scrolls.current = [];
    step.current = "on";
    setStack([{ k: "home" }]);
  }, []);
  // "+ Add" beside the tabs adds a client here, not a deal. (On a computer the bar is the way back to the deals.)
  const adds = isValidElement<{ onAdd?: () => void }>(bar) && !!bar.props.onAdd;
  const tabs = useMemo(() => (adds ? cloneElement(bar as React.ReactElement<{ onAdd?: () => void; adds?: string }>, { onAdd: () => go({ k: "start" }), adds: "Add a client" }) : bar), [bar, adds, go]);
  // Asked while Money is open already (a deal's page over it said "They signed").
  useEffect(() => {
    if (at === opened) return;
    opened = at;
    if (!at) return;
    const r = asked(at, view?.entries);
    // Set-up offered late, by a slow answer: a member who opened something here meanwhile keeps it.
    const late = at.setup && !at.files;
    setStack((s) => (late && s.length > 1 ? s : JSON.stringify(s[s.length - 1]) === JSON.stringify(r ?? { k: "home" }) ? s : ((step.current = "on"), [{ k: "home" }, ...(r ? [r] : [])])));
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = `${stack.length}${JSON.stringify(here)}`;
  useLayoutEffect(() => {
    const how = step.current;
    step.current = null;
    if (!how) return;
    placeAt(how === "back" ? scrolls.current.pop() : undefined);
    box.current?.querySelector<HTMLElement>("h1[tabindex]")?.focus({ preventScroll: true });
  }, [key]);

  /* ---- what the Pipeline keeps: the month work starts, and deals kept in this month ---- */
  const pipe = useCallback((action: Parameters<typeof tapDeal>[1]) => void tapDeal(toast, action), [toast]);
  // A deal that changed changes the forecast: Money is read again with every new answer from Pipeline.
  const had = useRef(view);
  useEffect(() => {
    if (had.current && had.current !== view) void loadMoney(true);
    had.current = view;
  }, [view]);

  const name = (id: string) => [...(page?.clients ?? []), ...(page?.past ?? [])].find((c) => c.id === id)?.face.name;
  const press: Mo["press"] = (m, b) => {
    const client = m.client;
    const deal = m.deal ?? m.deals?.[0]?.id ?? null;
    switch (b.act) {
      case "looksRight":
        return void (deal && act({ op: "wonTerms", deal, signed: true }));
      case "extra":
        return void (deal && act({ op: "wonTerms", deal, signed: true, extra: true }));
      case "changeIt":
        return void (deal && go({ k: "agreed", deal }));
      case "plan":
        return void (client && go({ k: "renewal", id: client, ...(b.months ? { months: b.months } : {}) }));
      case "retainer":
        return void (client && go({ k: "renewal", id: client, retainer: true }));
      case "pickDay": {
        // On the last day a card is any use there is no other day to pick: Merlin says so.
        const no = refusal({ op: "later", move: m.id, day: plusDays(page!.today, 1) });
        return no ? toast(no.say, true) : setLow({ k: "later", move: m.id });
      }
      case "clients":
        return go({ k: "outs", id: m.id });
      case "openDeal":
        if ((m.deals?.length ?? 0) > 1) return go({ k: "each", ids: m.deals!.map((d) => d.id) });
        return void (deal && openDeal(deal));
      case "signed":
        // An agreement on file that was not signed yet: its terms are known, so one tap signs it.
        return void (deal ? go({ k: "won", deal }) : client && act({ op: "signed", client }));
      case "month":
        return void (deal && setLow({ k: "month", deal }));
      case "followUp":
        return void (deal && openDeal(deal, "followUp"));
      case "lost":
        return void (deal && openDeal(deal, "lost"));
      case "keep":
        return pipe({ type: "pipeline.keep", ids: m.deals?.map((d) => d.id) ?? (deal ? [deal] : []) });
      case "stillYes":
      case "stillNo":
        return void (client && act({ op: "still", client, yes: b.act === "stillYes" }));
      case "stillReal":
        // A deal, or an agreement on file that was never signed.
        return void (deal ? act({ op: "stillReal", deal }) : client && act({ op: "stillReal", client }));
      case "backOn":
        return void (client && act({ op: "pause", client, from: null }));
      case "notYet": {
        // The pause goes on over this month; the card is back with the next one.
        const from = page?.clients.find((c) => c.id === client)?.paused?.from;
        return void (client && from && act({ op: "pause", client, from, to: page.today.slice(0, 7), was: from }));
      }
    }
  };

  const mo = useMemo<Mo | null>(
    () =>
      page && {
        page,
        wide: !!wide,
        tabs,
        adds,
        go,
        back,
        backTo: nameOf(stack[stack.length - 2], name),
        swap,
        home,
        act,
        press,
        toBoard,
        openDeal,
        addDeal,
        // Companies that fit their ideal client, best first: never a search or a list left on.
        findClient: () => {
          if (!app) return;
          if (app.table.query) app.table.setQuery("");
          if (app.table.tab === "following") app.table.setTab("all");
          askFits();
          openCompanies(app);
        },
        toDeals: toDeals ?? toBoard,
        bi,
      },
    [page, wide, tabs, stack, act, app, toBoard, openDeal, addDeal, bi], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    // The ring around what has the focus is for the keyboard (money.css): Tab brings it, a tap takes it away.
    <div className={bi ? "mo bi" : "mo"} ref={box} onKeyDownCapture={(e) => e.key === "Tab" && box.current?.setAttribute("data-keys", "")} onPointerDownCapture={() => box.current?.removeAttribute("data-keys")}>
      {stack.length > 1 && <Keeper onBack={back} />}
      {!mo ? (
        <>
          {failed ? bar : tabs}
          {failed ? (
            <Card>
              <h1 className="mo-h2" role="alert">
                {failed}
              </h1>
              <div className="mo-acts">
                <B go onClick={() => void loadMoney(true)}>
                  Try again
                </B>
              </div>
            </Card>
          ) : (
            <Waiting />
          )}
        </>
      ) : wide === null ? null : (
        <MoProvider value={mo}>
          <Screen r={here} key={here.k === "pay" ? `pay${here.ids[here.n]}` : here.k === "home" ? "home" : JSON.stringify(here)} />
          {low?.k === "later" && <LaterSheet move={low.move} onClose={() => setLow(null)} />}
          {low?.k === "month" && <MonthOf deal={low.deal} page={mo.page} onClose={() => setLow(null)} save={(start) => pipe({ type: "pipeline.terms", id: low.deal, start })} other={() => openDeal(low.deal, "month")} />}
        </MoProvider>
      )}
    </div>
  );
}

/** How often, and for how long, a screen waits for the entry of a sheet that just closed to leave the browser's history. */
const LOOK_MS = 30;
const LOOK_MAX_MS = 1200;
/**
 * Back (a phone's own gesture too) goes one screen back for as long as one is open over Money. Its place on the browser's history
 * is taken at once, so a sheet tapped open a moment later lies over it and Back closes that first. Only a sheet that is on its way
 * off is waited for: the step back that takes its entry away would take this one too.
 */
function Keeper({ onBack }: { onBack: () => void }) {
  const go = useRef(onBack);
  go.current = onBack;
  useEffect(() => {
    let off: (() => void) | null = null;
    let t: ReturnType<typeof setTimeout> | undefined;
    let left = LOOK_MAX_MS / LOOK_MS;
    const look = () => {
      const mark = (window.history.state as { tpSheet?: string } | null)?.tpSheet;
      if (mark && !backEntryIds().includes(mark) && left-- > 0) t = setTimeout(look, LOOK_MS);
      else off = openBackEntry(() => go.current());
    };
    look();
    return () => {
      clearTimeout(t);
      off?.();
    };
  }, []);
  return null;
}

function MonthOf({ deal, page, onClose, save, other }: { deal: string; page: Mo["page"]; onClose: () => void; save: (month: string) => void; other: () => void }) {
  const d = page.proposals.deals.find((x) => x.id === deal) ?? page.leftOut?.deals.find((x) => x.id === deal);
  // Not one of the page's own proposals: its month is changed on the deal itself.
  useEffect(() => {
    if (!d) (onClose(), other());
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  return d ? <MonthSheet name={`work with ${d.face.name}`} start={d.start.slice(0, 7)} onClose={onClose} save={save} /> : null;
}

function Screen({ r }: { r: Route }) {
  const { bi } = useMo();
  if (bi && r.k === "client" && !r.changed) return <BiOne side={{ k: "client", id: r.id }} />;
  if (bi && r.k === "year" && r.month) return <BiOne side={{ k: "month", month: r.month }} />;
  switch (r.k) {
    case "start":
      return <Ways />;
    case "add":
      return <Add />;
    case "pay":
      return <Pay ids={r.ids} n={r.n} />;
    case "sow":
      return <Sow id={r.id} />;
    case "ask":
      return <Ask />;
    case "year":
      return <Year by={r.by} month={r.month} />;
    case "client":
      return <ClientPage id={r.id} changed={r.changed} />;
    case "terms":
      return <Terms id={r.id} term={r.term} at={r.at} />;
    case "renewal":
      return <Renewal id={r.id} months={r.months} retainer={r.retainer} />;
    case "goal":
      return <Goal />;
    case "aim":
      return <AimPage />;
    case "earned":
      return <Earned />;
    case "setup":
      return <Setup files={r.files} />;
    case "fill":
      return <Build fill={r} />;
    case "build":
      return <Build setup={r.setup} />;
    case "drafts":
      return <Drafts />;
    case "won":
      return <Won deal={r.deal} />;
    case "agreed":
      return <Agreed deal={r.deal} missing={r.missing} />;
    case "moved":
      return <Moved deal={r.deal} />;
    case "each":
      return <Each ids={r.ids} />;
    case "moves":
      return <Moves />;
    case "outs":
      return <Outs id={r.id} />;
    default:
      return <First />;
  }
}
/** Its start page is behind them, whatever the last answer said. */
let behind = false;
/** Money, or the ways in while nothing is on file. */
function First() {
  const { page, bi } = useMo();
  const { view } = usePipeline();
  // The start page, until something on it is tapped or there is something of theirs to show. What was typed a moment ago may not be in the pipeline's own answer yet.
  const real = !nobodyYet(page) || page.goal.cents !== null;
  if (!view?.start?.money) behind = false;
  else if (real) behind = true;
  const begins = useHeld(bi && !!view?.start?.money && !real && !behind, real);
  if (begins) return <MoneyBegin />;
  if (bi) return <BiHome />;
  return page.empty ? <Ways first /> : <Home />;
}

/** Before the first answer: the page's own shape, still. */
const Waiting = () => {
  const box = (height: number, width?: string) => <div className="mo-bone" style={{ height, width, borderRadius: 18 }} />;
  return (
    <div aria-hidden="true" className="mo-wait">
      <div className="mo-bone head" />
      <div className="mo-wait three">{[1, 2, 3].map((k) => <div key={k}>{box(96)}</div>)}</div>
      <div className="mo-wait two">
        {box(420)}
        {box(195)}
      </div>
    </div>
  );
};
