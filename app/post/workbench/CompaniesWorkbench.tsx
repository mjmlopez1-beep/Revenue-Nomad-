"use client";

/**
 * Companies as a workbench (Main.dc.html, behind RN_UI2): the toolbar, the ideal-client line, the
 * Ask Merlin row, the bulk bar, the table with its fill rates, the Tools panel, and the bottom tabs
 * with the status line. A phone gets the card list (Cards.tsx), as today.
 *
 * It renders inside the app's Ui and CellUi providers (TradingPost), so every cell's lock spends
 * through the app's own unlock, and bulk runs through its unlockMany after one quote and one
 * confirm (SelectionBar, RunConfig). Its props are what the shell's AppCtx carries (view, infos, me,
 * openCompany, openPage, refresh), taken as an explicit object so the page registry can pass them.
 *
 * First visit (no company opened yet): pre-filtered to the ideal client and saying so, one
 * highlighted lock on the first row ("Open your first company. Free on the trial"), Tools closed,
 * and a one-line strip that moves to the next step (save the list with an alert) once it opens.
 */
import { NextStepSheet } from "../ui3/NextStep";
import { useRecord } from "../ui3/recordStore";
import { chipCount, hiringScoped } from "@/lib/countRules";
import { evidencePlan } from "@/lib/billing/rules";
import { keepPlace } from "../ui3/model";
import { markOpened, useFlashRow } from "../keepOpened";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMore, usePlaceScroll } from "../../ui/place";
import { COMPANY_PRICE, RN_EMPLOYEES, RN_REVENUE } from "@/lib/tableFields";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import { proOpensUsed } from "../display";
import type { Me, View } from "@/lib/tableTypes";
import { bestBuyer } from "@/lib/moves";
import { IconLock, IconX, useToast } from "../../ui/shared";
import { openPlans } from "../Billing";
import { CardList } from "../Cards";
import { FilterPanel } from "../Filters";
import { SaveViewSheet } from "../Hunt";
import { NoteSheet } from "../MoveNote";
import { PassSheet } from "../PeerSheets";
import { useLayout, store } from "../hooks";
import {
  fitsIcp, icpSourceWords,
  EMPTY_FILTERS, TABS, absolutePlace, activeCount, applyFilters, bandRange, criteriaOf, icpEmpty, noPostingHere, possibleTag, possibleWhy, revenueFirst, revenueFitOf, rowsFor, sortFor, sortRows, withIcpSpelled,
  type CoInfo, type Filters, type RecordType, type Row, type SortKey, type Tab,
} from "../model";
import { useUi, type AppPage } from "../ui";
import { pipelineAct } from "../pipelineStore";
import { colsOf, withCols } from "../place";
import { BottomTabs } from "./BottomTabs";
import { columnOf, defaultCols, fillRate, visibleColumns } from "./columns";
import { useWorkbenchSort } from "./useWorkbenchSort";
import { SelectionBar } from "./SelectionBar";
import { StatusLine } from "./StatusLine";
import { Toolbar, type ViewOption } from "./Toolbar";
import { FilterChips } from "./FilterChips";
import { ToolsPanel } from "./ToolsPanel";
import type { ToolDo, ToolTab } from "./tools";
import { Workbench } from "./Workbench";
import { companyCell } from "./cells";
import { useClosest } from "../useClosest";
import { useAppMaybe } from "../shell/pages";
import { LockedPair, OPEN_FOR, lockedPairOn } from "../LockedPair";
import { nextAfter, stepDoneWord } from "../journey";
import "./workbench.css";
import { withCommas } from "@/lib/withCommas";

/**
 * The list's place as the shell keeps it (shell/pages.tsx TableCtx): with it the view, the filters
 * and the sort are the app's own, so the address, a saved list opened from Home or Find, and the
 * header's breadcrumb all follow the workbench. Without it (the tests) the workbench keeps its own.
 */
export interface WorkbenchBind {
  tab: Tab;
  setTab: (t: Tab) => void;
  /** The filters, with `icp` on for the ideal-client view. */
  filters: Filters;
  setFilters: (f: Filters) => void;
  /** The member's own sort, or null for the view's default. */
  sort: SortKey | null;
  setSort: (s: SortKey | null) => void;
  /** The saved list on screen: its name and its columns (empty: the member's own). */
  listName?: string | null;
  listCols?: string[] | null;
}

/** What Ask Merlin's bar puts on the workbench: filters, a sort, columns to show. */
export interface WorkbenchAsk {
  filters?: Filters;
  sort?: SortKey | null;
  cols?: string[];
}

export interface CompaniesWorkbenchProps {
  view: View;
  infos: CoInfo[];
  me: Me;
  openCompany: (id: string, focus?: string) => void;
  openPage: (p: AppPage) => void;
  refresh: () => void;
  /** Ask Merlin's bar (F4), handed what it may set here. Without it the row keeps its quick chips. */
  askBar?: ReactNode | ((apply: (x: WorkbenchAsk) => void) => ReactNode);
  /** First visit, from the shell's firstVisit.ts. Without it: no company opened yet. */
  first?: boolean;
  /** The shell's place for the list (see WorkbenchBind). */
  bind?: WorkbenchBind;
  /** The strips dismissed (Profile.stripsOff, by key), and dismissing one. Without them a dismissal lasts this visit. */
  stripOff?: (key: string) => boolean;
  onStripOff?: (key: string) => void;
  /** Your network is on (RN_GOOGLE): the member's contacts are a source. */
  network?: boolean;
  /** Open the ideal-client sheet ("Change your ideal client"). */
  onEditIcp?: () => void;
  /** Open the plans for a gated item (the Close pill, a Pro signal). */
  onUpgrade?: (from: "evidence" | "signals" | "proposal") => void;
}

type ViewKey = "icp" | Tab;
const PAGE = 50;
const TYPE_TITLE: Record<RecordType, string> = { companies: "Companies", people: "People at these companies", engagements: "Seats at these companies" };
const colsKey = (memberId: string, t: RecordType) => `wb_cols_${memberId}_${t}`;
/** The columns in this browser for a list type (the fallback when the address and the list say none). */
const storedCols = (memberId: string, t: RecordType): string[] | null => {
  try {
    const x = JSON.parse(store.get(colsKey(memberId, t)) ?? "null");
    return Array.isArray(x) && x.every((v) => typeof v === "string") ? x : null;
  } catch {
    return null;
  }
};
/**
 * The columns a list opens with: for companies, the address's `cols=` (place.ts colsOf, so a reload or
 * a shared link keeps them), then the saved list's own; then this browser's; then the defaults.
 */
const readCols = (memberId: string, t: RecordType, listCols?: string[] | null): string[] => {
  const fromAddress = t === "companies" && typeof window !== "undefined" ? colsOf(window.location.search) : null;
  return fromAddress ?? (t === "companies" && listCols?.length ? listCols : null) ?? storedCols(memberId, t) ?? defaultCols(t);
};
/** The companies' columns in the address (`cols=`), none while they are the defaults. */
const writeColsAddress = (cols: string[]) => {
  try {
    const def = defaultCols("companies");
    const same = cols.length === def.length && cols.every((c, k) => c === def[k]);
    const next = `${window.location.pathname}${withCols(window.location.search, same ? null : cols)}${window.location.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", next);
  } catch {
    /* the address stays as it is */
  }
};

/** The ideal client in chips: "Function: Sales", "Industries: SaaS, Fintech", "Size: 11 to 500 people". */
function icpChips(me: Me): string[] {
  const icp = me.icp;
  const out: string[] = [];
  if (me.function) out.push(`Function: ${me.function}`);
  if (!icp) return out;
  if (icp.industries.length) out.push(`Industries: ${icp.industries.join(", ")}`);
  if (icp.employees.length) out.push(`Size: ${bandRange(RN_EMPLOYEES, icp.employees)} people`);
  if (icp.revenue.length) out.push(`Revenue: ${bandRange(RN_REVENUE, icp.revenue)}`);
  if (icp.countries.length) out.push(`Where: ${icp.countries.join(", ")}`);
  return out;
}

/** The rows opened from the table on screen, kept for this visit (keepOpened.ts). */
let wbPin: { key: string; m: Map<string, number> } = { key: "", m: new Map() };

export function CompaniesWorkbench({ view, infos, me, openCompany, openPage, askBar, first: firstProp, bind, stripOff: stripGone, onStripOff, network = false, onEditIcp, onUpgrade }: CompaniesWorkbenchProps) {
  const ui = useUi();
  const toast = useToast();
  const layout = useLayout();
  const live = ui.me;
  const hasIcp = !icpEmpty(me.icp);
  // Read once, when the page opens: opening the first company here moves the strip on to the next step, it doesn't end the first visit.
  const [first] = useState(() => firstProp ?? !(me.companiesUnlocked ?? 0));
  // A gated item opens the plans (Billing.tsx's host), unless the shell passes its own.
  const upgrade = onUpgrade ?? ((from: "evidence" | "signals" | "proposal") => openPlans(from === "signals" ? "billing" : "proposals"));
  const app = useAppMaybe();
  const closeOk = live.plan?.canClose ?? true;

  const [type, setType] = useState<RecordType>("companies");
  // The view, the filters and the sort: the shell's (bind), else the workbench's own.
  const [viewKeyOwn, setViewKeyOwn] = useState<ViewKey>(hasIcp ? "icp" : "all");
  const [filtersOwn, setFiltersOwn] = useState<Filters>(EMPTY_FILTERS);
  const [sortOwn, setSortOwn] = useState<SortKey | null>(null);
  const viewKey: ViewKey = bind ? (bind.tab === "all" && bind.filters.icp && hasIcp ? "icp" : bind.tab) : viewKeyOwn;
  const bound = bind?.filters;
  const filters: Filters = useMemo(() => (bound ? { ...bound, icp: false } : filtersOwn), [bound, filtersOwn]);
  const setFilters = (f: Filters) => (bind ? bind.setFilters({ ...f, icp: viewKey === "icp" && hasIcp }) : setFiltersOwn(f));
  const setViewKey = (k: ViewKey) => {
    if (!bind) return setViewKeyOwn(k);
    bind.setTab(k === "icp" ? "all" : k);
    bind.setFilters({ ...filters, icp: k === "icp" });
  };
  const sortPicked = bind ? bind.sort : sortOwn;
  const setSort = bind ? bind.setSort : setSortOwn;
  const [pageSize, setPageSize] = useState(PAGE);
  // How far down they were (ui/place.ts): a reload and Back find it. How many rows were shown is `limit`, below.
  const main = useRef<HTMLElement>(null);
  usePlaceScroll("wb.scroll", main);
  const [picked, setPicked] = useState<string[]>(() => readCols(me.id, "companies", bind?.listCols));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [toolsOpen, setToolsOpen] = useState<boolean | null>(null);
  const [toolsTab, setToolsTab] = useState<ToolTab>("enrich");
  const [run, setRun] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [lastRun, setLastRun] = useState<{ col: string; scope: string[]; spent: number } | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [alerted, setAlerted] = useState(false);
  const [stripOff, setStripOff] = useState<number>(-1);
  const [saveOpen, setSaveOpen] = useState(false);
  const [notes, setNotes] = useState<CoInfo[]>([]);
  const noteRec = useRecord(notes[0]?.c.id);
  const [passes, setPasses] = useState<CoInfo[]>([]);
  const [heroBusy, setHeroBusy] = useState(false);

  // Another list type, or another saved list with its own columns: its columns.
  const listColsKey = (bind?.listCols ?? []).join(",");
  const firstCols = useRef(true);
  useEffect(() => {
    if (firstCols.current) return void (firstCols.current = false);
    setPicked(type === "companies" && listColsKey ? listColsKey.split(",") : storedCols(me.id, type) ?? defaultCols(type));
  }, [me.id, type, listColsKey]);
  const saveCols = (next: string[]) => {
    // Closest evidence is Evidence Bank's (Close): off Close, picking it opens the plans instead.
    if (!closeOk && next.includes("evidence") && !picked.includes("evidence")) return upgrade("evidence");
    setPicked(next);
    store.set(colsKey(me.id, type), JSON.stringify(next));
    if (type === "companies") writeColsAddress(next);
  };
  const showCols = (ids: string[]) => {
    const add = ids.filter((id) => !picked.includes(id) && columnOf(type, id));
    if (add.length) saveCols([...picked, ...add]);
  };
  const showCol = (id: string) => showCols([id]);
  /** What Ask Merlin set: its filters (the ideal-client view when it kept the ideal client), its sort, its columns. */
  const applyAsk = (x: WorkbenchAsk) => {
    if (x.filters) {
      const k: ViewKey = x.filters.icp && hasIcp ? "icp" : "all";
      if (bind) {
        bind.setTab("all");
        bind.setFilters({ ...x.filters, icp: k === "icp" });
      } else {
        setViewKeyOwn(k);
        setFiltersOwn({ ...x.filters, icp: false });
      }
    }
    if (x.sort !== undefined) (colSort.clear(), setSort(x.sort));
    if (x.cols?.length) {
      showCols(x.cols);
      setFresh(new Set(x.cols));
    }
  };

  const tab: Tab = viewKey === "icp" ? "all" : viewKey;
  const eff: Filters = useMemo(() => ({ ...filters, icp: viewKey === "icp" && hasIcp }), [filters, viewKey, hasIcp]);
  const sort = sortFor(type, sortPicked ?? ((me.function || hasIcp) ? "best" : "fit"));
  const all = useMemo(() => rowsFor(type, infos), [type, infos]);
  // "Your ideal client" lists the companies that fit it (fitsIcp): the same rows, and count, as Home's list and Find's card. A list opened by name keeps its own filters.
  const icpOnly = viewKey === "icp" && hasIcp && !bind?.listName;
  const { rows: filtered0, facets } = useMemo(() => applyFilters(all, eff, tab, "", me), [all, eff, tab, me]);
  const filtered = useMemo(() => (icpOnly ? filtered0.filter((r) => fitsIcp(me.icp, r.i.c)) : filtered0), [filtered0, icpOnly, me.icp]);
  // A revenue range as asked: the companies whose band lies inside it first, then the possible ones (their band only overlaps it).
  const sorted = useMemo(() => revenueFirst(sortRows(filtered, sort, false, "", { me }), eff), [filtered, sort, me, eff]);
  // A possible row says so, with its band: "Possible · $1M to $5M" (never listed as if it matched).
  const possible = useCallback((r: Row) => (type === "companies" && revenueFitOf(eff, r.i.c) === "possible" ? possibleTag(r.i.c) : null), [eff, type]);
  const cellFor = useCallback(
    (id: string, r: Row) => {
      const tag = id === "company" ? possible(r) : null;
      return tag ? (
        <>
          {companyCell(id, r, me.function)}
          <span className="wb-possible" title={possibleWhy(eff, r.i.c) ?? undefined}>
            {tag}
          </span>
        </>
      ) : undefined;
    },
    [possible, me.function, eff],
  );
  const cols = visibleColumns(type, picked);
  // A header click sorts the whole list by that column, both ways; the Sort menu's pick clears it.
  const colSort = useWorkbenchSort(sorted, cols, `wb.${type}`);
  const pickSort = (s: SortKey) => (colSort.clear(), setSort(s));
  // A company opened from this table keeps its row while the table sorts again with its name now known, until the
  // table itself changes (another list, filter or sort), back from its page too; and it is shown again (keepOpened.ts).
  const pinKey = JSON.stringify([type, viewKey, filters, sort, colSort.key, colSort.dir, bind?.listName ?? null]);
  const [pinned, setPinnedRaw] = useState<Map<string, number>>(() => (wbPin.key === pinKey ? wbPin.m : new Map()));
  useEffect(() => {
    if (wbPin.key !== pinKey) {
      wbPin = { key: pinKey, m: new Map() };
      setPinnedRaw(wbPin.m);
    }
  }, [pinKey]);
  const pin = (key: string) => {
    const at = colSort.rows.findIndex((r) => r.key === key);
    if (at < 0) return;
    setPinnedRaw((m) => {
      const next = m.has(key) ? m : new Map(m).set(key, at);
      wbPin = { key: pinKey, m: next };
      return next;
    });
  };
  const keptRows = useMemo(() => keepPlace(colSort.rows, (r) => r.key, pinned), [colSort.rows, pinned]);
  const { flashId, flash } = useFlashRow(`wb.${type}`, keptRows.length > 0);
  const [limit, setLimit] = useMore("wb.rows", `${type}|${viewKey}|${pageSize}|${JSON.stringify(filters)}`, pageSize);
  const inView = keptRows.slice(0, limit);
  // Another list starts with nothing ticked. The same list drawn again (the whole table arriving) keeps its ticks.
  const rowsKey = JSON.stringify([type, viewKey, filters, pageSize]);
  const rowsOf = useRef(rowsKey);
  useEffect(() => {
    if (rowsOf.current === rowsKey) return;
    rowsOf.current = rowsKey;
    setSelected(new Set());
  }, [rowsKey]);
  // Scoped: a view other than All (the ideal client, a preset, a saved list) or a filter on. An unscoped list never says
  // its size, nor do the tabs and the View menu's All (owner decision 2026-12-13, lib/countRules.ts scopedCount).
  const scoped = viewKey !== "all" || activeCount(filters) > 0 || !!bind?.listName;
  const counts = useMemo(() => {
    // The same rows as the list above them: the ideal client keeps only the companies that fit it (icpOnly), here too.
    const n = (t: RecordType) => (scoped ? applyFilters(rowsFor(t, infos), eff, tab, "", me, true).rows.filter((r) => !icpOnly || fitsIcp(me.icp, r.i.c)).length : null);
    return { companies: n("companies"), people: n("people"), engagements: n("engagements") };
  }, [infos, eff, tab, me, scoped, icpOnly]);
  const views: ViewOption[] = useMemo(() => {
    const n = (t: Tab, icp: boolean) => applyFilters(all, { ...filters, icp }, t, "", me, true).rows.filter((r) => !icp || fitsIcp(me.icp, r.i.c)).length;
    const out: ViewOption[] = [];
    if (hasIcp) out.push({ key: "icp", label: "Your ideal client", hint: ((w) => w.charAt(0).toUpperCase() + w.slice(1))(icpSourceWords(me)), n: n("all", true) });
    out.push({ key: "all", label: type === "companies" ? "All companies" : "All", n: activeCount(filters) > 0 ? n("all", false) : undefined });
    // Unfiltered, a preset (Repeat hirers, Hiring now) says its count only while it is narrow (lib/countRules.ts chipCount),
    // and Hiring now none for a member with no function and no ideal client. You follow and You opened are the member's own.
    const filtered = activeCount(filters) > 0;
    const total = filtered ? 0 : n("all", false);
    const presetN = (t: Tab) => {
      const k = n(t, false);
      if (t !== "repeat" && t !== "hiring") return k;
      if (t === "hiring" && !filtered && !hiringScoped(me)) return undefined;
      return chipCount(k, total, filtered) ?? undefined;
    };
    for (const t of TABS) if (t.key !== "all") out.push({ key: t.key, label: t.key === "following" ? "You follow" : t.key === "unlocked" ? "You opened" : t.label, hint: t.hint, n: presetN(t.key) });
    return out;
  }, [all, filters, me, hasIcp, type]);
  // A saved list open here is named as itself in the view picker, with its own count, never as "Your ideal client" (A48).
  const named = bind?.listName ?? null;
  const viewsShown: ViewOption[] = named ? views.map((v) => (v.key === viewKey ? { ...v, label: named, hint: "Your saved list", n: filtered.length } : v)) : views;

  // Closest evidence (Evidence Bank, Close): asked for the companies on screen while its column shows; the counts always on Close.
  const evShown = type === "companies" && cols.some((c) => c.id === "evidence");
  const { summary: evSummary } = useClosest(evShown ? [...new Set(inView.map((r) => r.i.c.id))] : [], closeOk);
  const pickedRows = inView.filter((r) => selected.has(r.key));
  const pick = (key: string, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
  const pickAll = (on: boolean) => setSelected(on ? new Set(inView.map((r) => r.key)) : new Set());
  const toolsShown = toolsOpen ?? !first;

  /* ----- first visit ----- */
  // The first company to open is one with something on file: an empty one teaches nothing.
  const heroRow = first && type === "companies" && !opened ? inView.find((r) => r.i.c.hidden && !r.i.c.empty) ?? null : null;
  const freeOpen = !!live.proOpens && live.proOpens.left > 0;
  // The trial's companies for today are used: the row says so before any click, with no price (price.ts).
  const capped = proOpensUsed(live);
  const openHero = async (r: Row) => {
    setHeroBusy(true);
    pin(r.key);
    const ok = await ui.unlock({ entity: "company", id: r.i.c.id, field: "identity" });
    setHeroBusy(false);
    if (ok) (setOpened(r.i.c.id), flash(r.key));
  };
  const hero = heroRow
    ? {
        key: heroRow.key,
        node: (
          <span className="wb-hero-cell">
            {lockedPairOn(live, !!ui.fitsLocked?.(heroRow.i.c.id)) ? (
              // Free, and it fits their ideal client: the two choices (LockedPair.tsx).
              <LockedPair id={heroRow.i.c.id} onOpened={() => (setOpened(heroRow.i.c.id), flash(heroRow.key))} />
            ) : capped ? (
              <button type="button" className="btn btn-outline wb-hero-btn" disabled>
                <IconLock size={14} /> {CAPPED_SHORT}
              </button>
            ) : (
              <button type="button" className="btn btn-pine wb-hero-btn" onClick={() => void openHero(heroRow)} disabled={heroBusy} aria-busy={heroBusy}>
                <IconLock size={14} /> {freeOpen ? "Open your first company" : OPEN_FOR}
              </button>
            )}
            <span className="wb-hero-note">
              {capped ? (
                <strong>{cappedCount(live.proOpens?.of)}</strong>
              ) : (
                <>
                  <strong>{freeOpen ? "Free to open on your trial." : `${COMPANY_PRICE} credits.`}</strong> You see its name, website, {noPostingHere(heroRow.i) ? "open roles" : "job posting"} and who held the seat.
                </>
              )}
            </span>
            <span className="wb-hero-facts">{heroRow.i.teaser}</span>
          </span>
        ),
      }
    : null;
  const stage = opened ? (alerted ? 2 : 1) : 0;
  const openedName = opened ? infos.find((i) => i.c.id === opened)?.c.name ?? "The company" : "";
  // Each stage's strip has its own key, so dismissing the first doesn't hide "Step 4 done".
  const stripKey = ["companies", "companies-open", "companies-alert"][stage];
  // No "What this page is for" banner (owner, Dec 6, 2026): the heading and the first card say it. The strip shows only once a company is open.
  const showStrip = first && stage > 0 && stripOff !== stage && !stripGone?.(stripKey);
  const afterOpen = app ? nextAfter(app.start.card, "unlock") : null;

  /* ----- saving the list with an alert ----- */
  const spelled = withIcpSpelled(eff, me.icp);
  const herePlace = absolutePlace({ t: type, v: tab, s: sortPicked, f: eff, q: "" });
  const savedHere = (me.savedViews ?? []).find((v) => v.place === herePlace) ?? null;
  const listName = bind?.listName || (viewKey === "icp" ? "Your ideal client" : views.find((v) => v.key === viewKey)?.label ?? "Companies");
  const saveList = async (name: string, email: boolean) => {
    // The list keeps its kind and, on companies, the columns on screen (the connector and Home read them).
    const list = type === "companies" ? { kind: "companies" as const, cols: picked, alert: { on: email, email, slack: email } } : { kind: type === "people" ? ("people" as const) : ("seats" as const), alert: { on: email, email, slack: email } };
    const r = await ui.act({ type: "savedView", op: "save", name, email, place: herePlace, criteria: criteriaOf(spelled, null), list }, { quiet: true });
    if (!r.ok) return false;
    toast(r.message || "Saved.");
    setAlerted(true);
    return true;
  };

  /* ----- actions on the picked rows ----- */
  const companiesOf = (rows: Row[]) => {
    const seen = new Set<string>();
    return rows.map((r) => r.i).filter((i) => !seen.has(i.c.id) && (seen.add(i.c.id), true));
  };
  const toPipeline = async () => {
    const open = companiesOf(pickedRows).filter((i) => !i.c.hidden);
    const locked = companiesOf(pickedRows).length - open.length;
    if (!open.length) return toast("Open a company first. Then it can go in your pipeline.", true);
    const r = await pipelineAct({ type: "pipeline.add", companyIds: [...open.map((i) => i.c.id), ...companiesOf(pickedRows).filter((i) => i.c.hidden).map((i) => i.c.id)] });
    toast(r.message || (locked ? `${locked} still locked.` : "Added."), !r.ok);
  };
  const draftNotes = () => {
    const open = companiesOf(pickedRows).filter((i) => !i.c.hidden);
    const withBuyer = open.filter((i) => bestBuyer(i.c, me.function));
    const none = open.length - withBuyer.length;
    if (!withBuyer.length) return toast(open.length ? "No decision maker listed at these yet. Add one from Tools first." : "Open a company first. Then Merlin drafts the note.", true);
    if (none) toast(`${none === 1 ? "1 company has" : `${withCommas(none)} companies have`} no decision maker listed, so ${none === 1 ? "it is" : "they are"} left out.`);
    setNotes(withBuyer);
  };
  const passLeads = () => {
    const cos = companiesOf(pickedRows);
    if (!cos.length) return;
    setPasses(cos);
  };
  const needRows = (go: () => void) => () => (pickedRows.length ? go() : toast("Pick rows first: tick the box at the start of each one."));
  const onDo = (d: ToolDo) => {
    if (d.kind === "run") {
      setToolsOpen(true);
      setRun(d.col);
      return;
    }
    if (d.kind === "column") {
      showCol(d.col);
      setFresh(new Set([d.col]));
      return toast(`${columnOf(type, d.col)?.label ?? "The column"} is showing now.`);
    }
    if (d.kind === "type") return setType(d.type);
    if (d.kind === "page") {
      if (d.page === "proposals" && !(live.plan?.canClose ?? true)) return upgrade("proposal");
      return openPage(d.page);
    }
    if (d.kind === "alert") {
      const gated = (d.trigger === "leader" || d.trigger === "funding") && live.plan?.tier === "free";
      if (gated) return upgrade("signals");
      return setSaveOpen(true);
    }
    if (d.kind === "evidence") {
      if (!closeOk) return upgrade("evidence");
      if (type !== "companies") setType("companies");
      showCol("evidence");
      setFresh(new Set(["evidence"]));
      if (evSummary && !evSummary.ready) {
        toast("No case is ready in your Evidence Bank yet. Finish one and this column fills in, free.");
        return app?.openPage("evidence");
      }
      return toast("Each company now shows your closest case study, and why it fits.");
    }
    if (d.kind !== "action") return;
    if (d.action === "pipeline") return needRows(() => void toPipeline())();
    if (d.action === "notes") return needRows(draftNotes)();
    if (d.action === "pass") return needRows(passLeads)();
  };
  const runDone = (x: { col: string; scope: Row[]; done: number; spent: number }) => {
    if (x.col !== "company") showCol(x.col);
    setFresh(new Set([x.col]));
    setLastRun({ col: x.col, scope: x.scope.map((r) => r.key), spent: x.spent });
    setRun(null);
    if (x.col === "company" && x.done && first && !opened) setOpened(x.scope.find((r) => r.i.c.hidden)?.i.c.id ?? null);
  };
  // A column a run just filled comes into view.
  useEffect(() => {
    if (!fresh.size) return;
    const t = setTimeout(() => document.querySelector(".wb-th-fresh")?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }), 80);
    return () => clearTimeout(t);
  }, [fresh]);
  const runStatus = (() => {
    if (!lastRun) return null;
    const def = columnOf(type, lastRun.col);
    const scope = sorted.filter((r) => lastRun.scope.includes(r.key));
    if (!def || !scope.length) return null;
    const f = fillRate({ ...def, counts: "value" }, scope);
    return { label: def.label, filled: f.filled, of: f.of, spent: lastRun.spent };
  })();

  const filterPanel = () => <FilterPanel f={eff} setF={(f) => setFilters({ ...f, icp: false })} facets={facets} me={me} />;
  const filterN = activeCount(filters) + (eff.icp ? 1 : 0);
  const openRow = (r: Row) => (pin(r.key), markOpened(`wb.${type}`, r.key), openCompany(r.i.c.id, r.key));
  const evidenceGated = !closeOk;
  const toolCtx = { me: live, network, close: live.plan?.canClose ?? true };

  // Companies' Ask Merlin bar, full width at the top (CompaniesAsk.tsx: Find's plain-words search since 2026-12-15).
  const askTop = type === "companies" && askBar ? <div className="wb-askbar">{typeof askBar === "function" ? askBar(applyAsk) : askBar}</div> : null;
  // What the list is filtered by, as chips under the bar (FilterChips.tsx): each one changes or comes off on its own.
  const chipRow = <FilterChips f={filters} setF={(f) => setFilters({ ...f, icp: false })} facets={facets} panel={filterPanel} />;

  // The sheets the list opens (Save as alert, a note, a referral). One block for both layouts: the phone once left it
  // out, so Save as alert, the Ask bar's "alert me" and the bulk Draft and Refer did nothing there (button audit #5, #41).
  const sheets = (
    <>
    {saveOpen && <SaveViewSheet defaultName={listName} emailOn={view.email} existing={savedHere} onSave={saveList} onClose={() => setSaveOpen(false)} />}
    {/* The one way in and next step, the same as every page (lib/company/record.ts): one company at a time. */}
    {notes[0] && <NextStepSheet key={notes[0].c.id} id={notes[0].c.id} rec={noteRec} onClose={() => setNotes((n) => n.slice(1))} />}
    {passes[0] && <PassSheet key={passes[0].c.id} company={passes[0].c.id} from="record" infos={infos} onClose={() => setPasses((p) => p.slice(1))} />}
    </>
  );
  const alertText = savedHere?.email || alerted ? "Alert on · new roles" : "Save as alert";

  /* ----- the phone: the card list, with the view and the filters ----- */
  if (layout === "phone")
    return (
      <div className="wb wb-phone">
        <h1 className="sr-only">{TYPE_TITLE[type]}</h1>
        {askTop}
        {chipRow}
        <div className="wb-phone-bar">
          <label className="wb-phone-view">
            <span>View</span>
            <select value={viewKey} onChange={(e) => setViewKey(e.target.value as ViewKey)}>
              {viewsShown.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                  {v.n !== undefined ? ` · ${v.n}` : ""}
                </option>
              ))}
            </select>
          </label>
          {scoped && <span className="wb-phone-n num">{sorted.length.toLocaleString("en-US")} {sorted.length === 1 ? "row" : "rows"}</span>}
          <button type="button" className="wb-tb wb-phone-alert m-btn m-btn-secondary m-btn-sm" onClick={() => setSaveOpen(true)}>
            {alertText}
          </button>
        </div>
        {first && viewKey === "icp" && hasIcp && <p className="wb-icp-line">Filtered to your ideal client, {icpSourceWords(me)}.</p>}
        <CardList type={type} rows={inView} me={me} onOpen={openRow} tab={tab} tag={possible} />
        {sorted.length > limit && (
          <button type="button" className="btn wb-more" onClick={() => setLimit((n) => n + pageSize)}>
            Show {Math.min(pageSize, sorted.length - limit)} more
          </button>
        )}
        {sheets}
      </div>
    );

  return (
    <div className="wb">
      <h1 className="sr-only">
        {TYPE_TITLE[type]}: {listName}
      </h1>
      {askTop}
      {chipRow}
      {showStrip && (
        <section aria-label="About this page" className={`wb-strip${stage ? " wb-strip-done" : ""}`}>
          {stage === 1 && (
            <>
              <span className="wb-strip-t">
                <strong>{app ? stepDoneWord(app.start.journey, "unlock") : ""}{openedName} is open.</strong> Its name, its website and who held the seat now show, and it stays open for you.
              </span>
              {afterOpen && app && (
                <button type="button" className="btn btn-pine" onClick={() => app.start.runJourney(afterOpen.key)}>
                  {afterOpen.go}
                </button>
              )}
              {opened && (
                <button type="button" className="tp-flink wb-strip-link" onClick={() => openCompany(opened)}>
                  See the company
                </button>
              )}
            </>
          )}
          {stage === 2 && (
            <span className="wb-strip-t">
              <strong>Merlin is watching this list.</strong> You get an email when a company on it starts hiring.
            </span>
          )}
          <button type="button" className="wb-iconbtn" aria-label="Dismiss" onClick={() => (setStripOff(stage), onStripOff?.(stripKey))}>
            <IconX size={16} />
          </button>
        </section>
      )}

      <Toolbar
        type={type}
        views={viewsShown}
        view={viewKey}
        onView={(k) => setViewKey(k as ViewKey)}
        picked={picked}
        shownCols={cols.length}
        onCols={saveCols}
        onColsReset={() => saveCols(defaultCols(type))}
        inView={inView.length}
        total={sorted.length}
        scoped={scoped}
        pageSize={pageSize}
        onPageSize={setPageSize}
        filterN={filterN}
        filterCount={false}
        filterPanel={filterPanel}
        sort={sort}
        sortWords={colSort.words}
        onSort={pickSort}
        alertText={alertText}
        onAlert={() => setSaveOpen(true)}
        toolsOpen={toolsShown}
        onTools={() => setToolsOpen(!toolsShown)}
        toolsText={first && !toolsShown ? "Tools: add columns" : "Tools"}
      />

      {viewKey === "icp" && hasIcp && (
        <div className="wb-icp">
          <span>{first ? `Already filtered to your ideal client, ${icpSourceWords(me)}:` : "Your ideal client:"}</span>
          {icpChips(me).map((c) => (
            <span key={c} className="wb-chip">
              {c}
            </span>
          ))}
          {onEditIcp && (
            <button type="button" className="tp-flink" onClick={onEditIcp}>
              Change your ideal client
            </button>
          )}
        </div>
      )}

      {type === "companies" && (
        <div className="wb-ask">
          <button type="button" className="wb-askchip" onClick={() => onDo({ kind: "run", col: "decider" })}>
            Add the decision maker
          </button>
          <button type="button" className="wb-askchip" onClick={() => onDo({ kind: "evidence" })}>
            Match my evidence{evidenceGated && <span className="wb-pill-gate">{evidencePlan()}</span>}
          </button>
        </div>
      )}

      {pickedRows.length > 0 && (
        <SelectionBar
          type={type}
          rows={pickedRows}
          onClear={() => setSelected(new Set())}
          onPipeline={() => void toPipeline()}
          onNotes={draftNotes}
          onPass={passLeads}
          onDone={(x) => (x.done && first && !opened && type === "companies" ? setOpened(pickedRows.find((r) => r.i.c.hidden)?.i.c.id ?? null) : undefined)}
        />
      )}

      <div className="wb-body">
        <section ref={main} aria-label={TYPE_TITLE[type]} className="wb-main">
          {sorted.length ? (
            <Workbench
              type={type}
              rows={inView}
              cols={cols}
              mine={me.function}
              selected={selected}
              onPick={pick}
              onPickAll={pickAll}
              onOpen={openRow}
              sort={sort}
              onSort={pickSort}
              sorter={colSort}
              onAddColumn={() => {
                setToolsOpen(true);
                setRun(null);
                setToolsTab("enrich");
              }}
              hero={hero}
              fillNote={first}
              fresh={fresh}
              rowClass={(r) => (r.key === flashId ? "row-flash" : pinned.has(r.key) ? "wb-opened" : "")}
              cell={cellFor}
            />
          ) : (
            <div className="wb-empty-list">
              <strong>Nothing matches these filters.</strong>
              {filters.revenue.length > 0 && (
                <button type="button" className="tp-flink" onClick={() => setFilters({ ...filters, revenue: [], revenueMin: 0, revenueMax: 0, revenueUnknown: false, icp: false })}>
                  Take off revenue
                </button>
              )}
              <button type="button" className="tp-flink" onClick={() => (setFilters(EMPTY_FILTERS), setViewKey("all"))}>
                Show every company
              </button>
            </div>
          )}
          {sorted.length > limit && (
            <button type="button" className="btn wb-more" onClick={() => setLimit((n) => n + pageSize)}>
              Show {Math.min(pageSize, sorted.length - limit)} more
            </button>
          )}
        </section>
        {toolsShown && (
          <ToolsPanel type={type} ctx={toolCtx} tab={toolsTab} onTab={setToolsTab} run={run} onRun={setRun} rows={inView} picked={pickedRows} onDo={onDo} onRunDone={runDone} onClose={() => setToolsOpen(false)} take={toolsOpen !== null} />
        )}
      </div>

      <BottomTabs type={type} counts={counts} onType={setType} status={<StatusLine me={live} run={runStatus} />} />

      {sheets}
    </div>
  );
}
