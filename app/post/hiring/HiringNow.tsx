"use client";

import dynamic from "next/dynamic";
const AlertPanel = dynamic(() => import("./AlertPanel").then(m => m.AlertPanel), { ssr: false, loading: () => <span role="status">Loading…</span> });
import { RATES_PRO } from "@/lib/tableFields";
import { Loading } from "../states";
import { PageShell } from "../ui3/frames";

/**
 * Hiring now (HiringNow.dc.html, Signals / Hiring now in the new look): every open fractional role
 * Merlin finds on job boards, on the Stage 1 workbench (workbench/Workbench.tsx, SelectionBar), in
 * place of the table while it lists open roles (shell/slots.ts hiring2), so every old Hiring now
 * address lands here and the address, the rail and a saved view follow it.
 *
 *   Views     your function (the default, as Hiring now always led with it), every function (the
 *             table's allFns, the address's af=1), the roles you pitched, and at the foot the roles
 *             that closed in the last 30 days. Companies hiring and People at these companies are
 *             the same filters on the other lists.
 *   Columns   Role, Function, Company (a locked one by its free facts), Listed, Rate ("No rate
 *             posted", or its lock: the posting, rate and hours are one purchase), Hours, Fit to
 *             you, Your way in, Status (New, Seen, Pitched); and Closest evidence (Evidence Bank,
 *             Close only, the member's case most like each company), Size and HQ, Past fractional hires.
 *   Drawer    a row opens the role on the right (RoleDrawer.tsx): the posting, who is hiring, the
 *             way in, and open the company, draft a note, add to pipeline, refer it to a peer.
 *   Alert     "Save as alert" saves the view as a list of open roles with its alert on
 *             (AlertPanel.tsx, F5): the weekly email, and Slack when roles open. Free.
 *   First     pre-filtered to the member's function, one strip, the alert offer as the one
 *             highlighted spot (Getting started step 5).
 *
 * Everything Hiring now had in the table stays: the function first with every function a tap away,
 * the ideal client on or off (and every role of the function when none fit it), new this week, the
 * last scan, the filters, the sorts, Ask Merlin, the other lists with the same filters, the record
 * on a row (open the company page), and on phones the card list. No export anywhere.
 */
import { evidencePlan } from "@/lib/billing/rules";
import { SOON_TAG } from "@/lib/soon";
import { Count, ListFailed, ListLoading } from "../loadState";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AskVocab } from "@/lib/ask";
import { buildMove, moveSent } from "@/lib/moves";
import type { SavedViewRec } from "@/lib/tableTypes";
import { IconFilter, IconPlus, useToast } from "../../ui/shared";
import { AskBar } from "../AskBar";
import { CardList } from "../Cards";
import { FilterPanel } from "../Filters";
import { NoteSheet } from "../MoveNote";
import { PassSheet } from "../PeerSheets";
import { CompanyName, engCell } from "../Tables";
import { openPlans } from "../Billing";
import { fmtStamp } from "../RoleDate";
import { filtersFromAsk } from "../find/findModel";
import { firstOf, ownOf } from "../firstVisit";
import { store } from "../hooks";
import { activeCount, applyFilters, bundleLead, hireCounts, icpEmpty, icpLabel, isHiringRole, isNetworkListing, isOpenRole, namedFn, newThisWeek, openSince, rowsFor, shown, type Row } from "../model";
import { kindLabel, networkGroupTitle } from "@/lib/oppKind";
import { openWay, useGetIn } from "../network/useWays";
import { useWarmShared } from "../ui3/data";
import { pipelineAct, usePipeline } from "../pipelineStore";
import { Anchored, useUi } from "../ui";
import { ShellHeader } from "../shell/Header";
import { PageStrip } from "../shell/PageStrip";
import { askGo, useApp } from "../shell/pages";
import { SelectionBar } from "../workbench/SelectionBar";
import { Workbench } from "../workbench/Workbench";
import { closestOf, labelWords } from "../workbench/closest";
import { useClosest } from "../useClosest";
import { RoleResults } from "./RoleResults";
import { roleQuery, ROLE_PAGE_SIZE } from "./roleQuery";
import { RoleDrawer, roleTitle } from "./RoleDrawer";
import {
  CHIP_LABEL, HIRE_SORTS, HIRING_DEFAULT_COLS, alertKeeps, alertName, alertSaveBody, alertTitle, alertWhat, chipTest, closedLately, fitOf, fnOf, footWords, hireSortOf, hirePlace,
  hiringColumns, hoursOf, inView, listedOf, pastHires, pitchedAt, rateOf, roleLists, rolesWords, sizeHq, sortRoles, statusOf, wayOf, waysWith,
  type HireChip, type HireSort, type HireView, type PipeMap, type WayMap,
  emptyWords,
  chipRows,
  partOf,
  viewCounts,
  scanLine,
  closeWords,
} from "./hiringModel";
import { cappedCount } from "@/lib/priceWords";
import { useWorkbenchSort, workbenchSortCols, type ExtraSorts } from "../workbench/useWorkbenchSort";
import { sorterOf } from "@/app/ui/sortCore";
import { rowSortSpec } from "../rowSort";
import "../workbench/workbench.css";
import "./hiring.css";

const PAGE = ROLE_PAGE_SIZE;
const n = (x: number) => x.toLocaleString("en-US");
const STRIP =
  "Every open fractional role Merlin finds on job boards, newest first. Pick a role to read its posting and see who is hiring, check your way in, then pitch it or refer it to a peer who fits better.";

/* ----- the member's own conveniences, in their browser: roles opened here, extra columns ----- */
const seenKey = (id: string) => `hn_seen_${id}`;
const colsKey = (id: string) => `hn_cols_${id}`;
const readList = (k: string): string[] => {
  try {
    const x = JSON.parse(store.get(k) ?? "[]");
    return Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
};

const VIEW_TITLE = (v: HireView, fn: string | null) => (v === "mine" && fn ? `${fn} roles for me` : v === "pitched" ? "Roles I pitched" : v === "closed" ? "Closed in the last 30 days" : "All open roles");

export function HiringNow() {
  const c = useApp();
  const t = c.table;
  const ui = useUi();
  const toast = useToast();
  const me = c.me;
  const live = ui.me;
  const myFn = namedFn(me.function);
  const hasIcp = !icpEmpty(me.icp);
  const close = live.plan?.canClose ?? true;
  // Read once, when the page opens: opening a company here moves the page on, it doesn't end the first visit under the member.
  const [first] = useState(() => firstOf("hiring", ownOf("hiring", me)).first);
  const [mode, setMode] = useState<"pitched" | "closed" | null>(null);
  const view: HireView = mode ?? (t.allFns || !myFn ? "all" : "mine");
  const filterKey = roleQuery(t.filters, view === "all", "newest");
  const [back] = useState(() => c.roleReturn?.filterKey === filterKey ? c.roleReturn : undefined);
  const [chips, setChips] = useState<Set<HireChip>>(() => new Set(back?.chips));
  const [sort, setSortRaw] = useState<HireSort>(() => back?.sort ?? hireSortOf(t.sortPicked));
  /** Clears a header's sort when the Sort panel picks one (set once the rows are sorted, below). */
  const colSortRef = useRef<(() => void) | null>(null);
  const [panel, setPanel] = useState<"cols" | "sort" | "filter" | null>(null);
  const [extras, setExtras] = useState<string[]>(() => readList(colsKey(me.id)));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<string | null>(null);
  const [loadingTools, setLoadingTools] = useState(false);
  const [aside, setAside] = useState<"role" | "alert" | null>(null);
  const [seen, setSeen] = useState<Set<string>>(() => new Set(readList(seenKey(me.id))));
  const [limit, setLimit] = useState(back?.limit ?? PAGE);
  useEffect(() => {
    if (!back) return;
    c.clearRoleReturn?.();
    const frame = requestAnimationFrame(() => {
      document.querySelector(`.hn-host [data-row="${CSS.escape(back.key)}"]`)?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
    // Consume a record return only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [fitOnly, setFitOnly] = useState(false);
  const [alertDone, setAlertDone] = useState(false);
  const [notes, setNotes] = useState<Row[]>([]);
  const [passes, setPasses] = useState<Row[]>([]);
  const [line, setLine] = useState<{ key: string; text: string; go?: { label: string; do: () => void } } | null>(null);
  const filterRef = useRef<HTMLButtonElement>(null);

  const setView = (v: HireView) => {
    setLimit(PAGE);
    setSelected(new Set());
    if (v === "pitched" || v === "closed") return setMode(v);
    setMode(null);
    t.setAllFns?.(v === "all");
  };
  const setSort = (s: HireSort) => {
    colSortRef.current?.();
    setSortRaw(s);
    // The table's own sorts go in the address too (a saved view keeps them).
    if (t.sorts.some((x) => x.key === s)) t.setSort(s);
  };
  const markSeen = (ids: string[]) =>
    setSeen((s) => {
      const nx = new Set(s);
      ids.forEach((id) => nx.add(id));
      store.set(seenKey(me.id), JSON.stringify([...nx].slice(-500)));
      return nx;
    });

  /* ----- the member's pipeline and ways in ----- */
  const { view: pipeline } = usePipeline();
  const pipe: PipeMap = useMemo(() => new Map((pipeline?.entries ?? []).filter((e) => e.stage !== "lost" && e.stage !== "notnow").map((e) => [e.company, { stage: e.stage, sent: e.dates.sent ?? null }])), [pipeline]);
  const getIn = useGetIn();
  // The map's routes, and every company Warm Paths counts a warm path at (warmAt): the same mark Warm Paths and Home give.
  const warmData = useWarmShared().data;
  const ways: WayMap | null = useMemo(() => waysWith(getIn.data?.rows ?? null, warmData?.warmAt), [getIn.data, warmData]);
  const statusCtx = useMemo(() => ({ since: t.since, seen, pipe }), [t.since, seen, pipe]);

  /* ----- the rows ----- */
  const all = useMemo(() => rowsFor("engagements", c.infos), [c.infos]);
  // Every count on this page comes from one place (model.ts hireCounts), the one the sidebar and the table read.
  const hc = useMemo(() => hireCounts(all, t.filters, me), [all, t.filters, me]);
  const open = hc.all;
  const mineN = hc.mine.length;
  // None of the member's function fits the ideal client: every role of the function, with a line that says so (as the table does).
  const liftOn = hc.lifted && !fitOnly;
  const lift = view === "mine" && liftOn ? hc.everyone.mine : null;
  const words = (k: number, v: HireView = view) => rolesWords(k, { view: v, myFn, icpOn: hc.icpOn && !(v === "mine" && liftOn), lifted: v === "mine" && liftOn });
  const closed = useMemo(() => applyFilters(closedLately(all), { ...t.filters, roleState: [] }, "all", "", me, true).rows, [all, t.filters, me]);
  const pitched = (r: Row) => !!pitchedAt(r, pipe);
  const base = view === "closed" ? closed : lift ?? inView(open, view, myFn, pitched);
  const chipCtx = { ways, me };
  const rows = useMemo(() => sortRoles(chipRows(base, chips, chipCtx), sort, me), [base, chips, sort, me, ways]); // eslint-disable-line react-hooks/exhaustive-deps
  const colCtx = { me, ways, status: statusCtx, first };
  const allCols = hiringColumns(colCtx);
  const cols = allCols.filter((x) => HIRING_DEFAULT_COLS.includes(x.id) || extras.includes(x.id));
  // A header click sorts every role by that column, both ways; the Sort panel's pick clears it.
  const colSorts: ExtraSorts = useMemo(
    () => ({
      fit: { kind: "number", get: (r) => fitOf(r, me).order },
      way: {
        kind: "number",
        get: (r) => {
          const w = wayOf(r, ways, first);
          return w.has ? Number(/(\d+)%/.exec(w.sub)?.[1] ?? 0) : null;
        },
      },
      status: { kind: "text", get: (r) => statusOf(r, statusCtx).label },
      sizeHq: rowSortSpec("employees"),
      past: { kind: "number", get: (r) => r.i.c.friendly.fractional || null },
    }),
    [me, ways, first, statusCtx],
  );
  const colSort = useWorkbenchSort(rows, cols, "hiring", colSorts);
  colSortRef.current = colSort.clear;
  const shownRows = colSort.rows.slice(0, limit);
  const pitchedN = useMemo(() => open.filter(pitched).length, [open, pipe]); // eslint-disable-line react-hooks/exhaustive-deps
  // What each view's tab counts: the view's own list before any quick filter, the same whichever tab is open (QA audit FUNC-6).
  const tabN = viewCounts(hc, { fitOnly, pitched: pitchedN, closed: closed.length });
  const listedMine = tabN.mine;
  const freshMine = useMemo(() => (liftOn ? hc.everyone.mine : myFn ? hc.mine : open).filter((r) => r.e && newThisWeek(r.e)).length, [liftOn, hc, myFn, open]);
  // Close to the ideal client (data audit 2026-12-12): the member's function's roles one step outside it, in a group of
  // their own under the fits, said as such and never counted in the views' numbers (model.ts hireCounts close).
  const closeRows = useMemo(() => (view === "mine" && hc.icpOn ? sortRoles(hc.close, sort, me) : []), [view, hc, sort, me]);
  // The group's headers sort it too, by the same column as the list above (one sort for the page, never a header that does nothing).
  const closeSortCols = useMemo(() => workbenchSortCols(cols, colSorts), [cols, colSorts]);
  const closeSort = useMemo(
    () => sorterOf(closeRows, closeSortCols, { state: colSort.key ? { key: colSort.key, dir: colSort.dir } : null, set: colSort.set }),
    [closeRows, closeSortCols, colSort.key, colSort.dir, colSort.set],
  );
  const closeHead = closeRows.length ? (
    <div className="hn-close-h" id="hn-close-h">
      <h2 className="m-h3">Close to your ideal client</h2>
      <p className="m-sub">
        {closeWords(closeRows.length, myFn)}
      </p>
    </div>
  ) : null;
  // Talent networks, fractional firms and marketplaces calling for fractionals (lib/oppKind.ts): their own group under the
  // list, never in Hiring now's rows or its counts, and never a hiring signal at the company that posted them.
  const netRows = useMemo(
    () =>
      view === "closed" || view === "pitched"
        ? []
        : all
            .filter((r) => r.e && isNetworkListing(r.e) && (view !== "mine" || !myFn || shown(r.e.cells.function) === myFn))
            .sort((a, b) => String(openSince(b.e!) ?? "").localeCompare(String(openSince(a.e!) ?? ""))),
    [all, view, myFn],
  );
  const netGroup = netRows.length ? (
    <section className="hn-close hn-network" aria-labelledby="hn-net-h" data-network-group={netRows.length}>
      <div className="hn-close-h" id="hn-net-h">
        <h2 className="m-h3">{networkGroupTitle(view === "mine" ? myFn : null)}</h2>
        <p className="m-sub">Networks and firms, not companies hiring. Not counted above.</p>
      </div>
      <CardList type="engagements" rows={netRows.slice(0, PAGE)} me={me} onOpen={(r) => c.openCompany(r.i.c.id, r.key)} tab="all" />
    </section>
  ) : null;
  useEffect(() => setSelected(new Set()), [t.filters, view]);

  /* ----- the drawer ----- */
  const cur = sel ? rows.find((r) => r.key === sel) ?? all.find((r) => r.key === sel) ?? null : null;
  const openRow = (r: Row) => {
    setSel(r.key);
    setAside("role");
    setLine(null);
    if (r.e) markSeen([r.e.id]);
  };
  const closeAside = () => (setAside(null), setSel(null));
  // Escape is the panel's own (SidePanel, on the one overlay system).

  /* ----- actions ----- */
  const companies = (rs: Row[]) => {
    const seenCo = new Set<string>();
    return rs.map((r) => r.i).filter((i) => !seenCo.has(i.c.id) && (seenCo.add(i.c.id), true));
  };
  const toPipeline = async (rs: Row[]) => {
    const cos = companies(rs);
    if (!cos.some((i) => !i.c.hidden)) return toast("Open a company first. Then it can go in your pipeline.", true);
    const r = await pipelineAct({ type: "pipeline.add", companyIds: cos.filter((i) => !i.c.hidden).map((i) => i.c.id) });
    toast(r.message || "Added.", !r.ok);
    if (r.ok && rs.length === 1) setLine({ key: rs[0].key, text: "In your pipeline.", go: { label: "Open pipeline", do: () => c.openPage("pipeline") } });
  };
  const draft = (rs: Row[]) => {
    const ok = rs.filter((r) => !r.i.c.hidden);
    if (!ok.length) return toast("Open the company first, so Merlin knows who the note is for. It is free on your trial.", true);
    setNotes(ok);
  };
  /** The note for one role: Merlin's open-role move, about this role (the company's other open roles left out of it). */
  const moveFor = (r: Row) => {
    const e = r.e!;
    const co = { ...r.i.c, engagements: r.i.c.engagements.filter((x) => !isOpenRole(x) || x.id === e.id) };
    return buildMove(co, { id: r.i.c.id, kinds: ["role"], lines: [] }, undefined, live);
  };

  /* ----- the alert (F5) ----- */
  const current = t.views.find((v) => v.id === t.currentView) ?? null;
  const here = hirePlace(view, t.filters, sort);
  const savedHere: SavedViewRec | null = current ?? (me.savedViews ?? []).find((v) => v.place === here) ?? null;
  const alertOn = !!savedHere && (savedHere.alert ? savedHere.alert.on : savedHere.email);
  const anyAlert = alertDone || (me.savedViews ?? []).some((v) => (v.kind === "roles" || /(^|&)v=hiring(&|$)/.test(v.place ?? "")) && (v.alert ? v.alert.on : v.email));
  const canAlert = view === "mine" || view === "all";
  const saveAlert = async (name: string, slack: boolean) => {
    if (savedHere) {
      const r = await ui.act({ type: "savedView", op: "alert", id: savedHere.id, list: { alert: { on: true, email: true, slack } } }, { quiet: true });
      if (!r.ok) return false;
      if (name !== savedHere.name) await ui.act({ type: "savedView", op: "rename", id: savedHere.id, name }, { quiet: true });
      toast(r.message || "Saved.");
    } else {
      const r = await ui.act(alertSaveBody({ view, myFn, f: t.filters, icp: me.icp, sort, name, slack }), { quiet: true });
      if (!r.ok) return false;
      toast(r.message || "Saved. Merlin tells you when a role like these is posted.");
    }
    setAlertDone(true);
    void c.refresh();
    return true;
  };
  const alertOff = async () => {
    if (!savedHere) return true;
    const r = await ui.act({ type: "savedView", op: "alert", id: savedHere.id, list: { alert: { on: false } } }, { quiet: true });
    if (!r.ok) return false;
    toast(r.message || "Alert off.");
    setAlertDone(false);
    void c.refresh();
    return true;
  };
  const otherAlert = async (v: SavedViewRec, on: boolean) => {
    const r = await ui.act({ type: "savedView", op: "alert", id: v.id, list: { alert: { on } } }, { quiet: true });
    toast(r.message || (on ? "Alert on." : "Alert off."), !r.ok);
    if (r.ok) void c.refresh();
  };
  const openAlert = () => (setSel(null), setAside("alert"), setPanel(null));

  /* ----- columns ----- */
  // Closest evidence (Evidence Bank, Close): asked for the companies on screen while its column shows.
  const { summary: evSummary } = useClosest(close && extras.includes("evidence") ? [...new Set(shownRows.map((r) => r.i.c.id))] : [], close && extras.includes("evidence"));
  const toggleCol = (id: string) => {
    if (id === "evidence" && !close) return openPlans("proposals");
    const next = extras.includes(id) ? extras.filter((x) => x !== id) : [...extras, id];
    setExtras(next);
    store.set(colsKey(me.id), JSON.stringify(next));
  };
  const cell = (id: string, r: Row): ReactNode => {
    const e = r.e!;
    const i = r.i;
    switch (id) {
      case "role": {
        const st = statusOf(r, statusCtx);
        return (
          <span className="hn-two">
            <span className={`hn-role${st.k === "new" ? " hn-b" : ""}`}>{e.cells.role?.s === "locked" ? engCell(i, e, "role") : roleTitle(r)}</span>
            {/* A confirmed engagement through an intermediary says so ("Through Acme Staffing", lib/oppKind.ts). */}
            <span className="hn-sub">{[shown(e.cells.type) ?? "Type not listed", e.kind ? kindLabel(e.kind, i.c.hidden ? null : e.through) : null].filter(Boolean).join(" · ")}</span>
          </span>
        );
      }
      case "fn": {
        const fn = fnOf(e);
        return fn ? <span className={`chip tp-fn${fn === myFn ? " tp-fn-me" : ""}`}>{fn}</span> : <span className="hn-muted">Not on file</span>;
      }
      case "company": {
        const more = i.engs.filter(isHiringRole).length - 1;
        return (
          <span className="hn-two">
            <CompanyName i={i} following={i.c.following} tagged={false} />
            {!i.c.hidden && <span className="hn-sub">{[shown(i.c.cells.industry), shown(i.c.cells.revenue), more > 0 ? `${more + 1} open roles` : null].filter(Boolean).join(" · ")}</span>}
            {i.c.hidden && more > 0 && <span className="hn-sub">{more + 1} open roles</span>}
          </span>
        );
      }
      case "listed": {
        const l = listedOf(e);
        return (
          <span className="hn-two">
            <span className="hn-listed num">
              {l.fresh && <span className="live-dot" role="img" aria-label="New this week" />}
              {l.day}
            </span>
            <span className="hn-sub">{l.ago}</span>
          </span>
        );
      }
      case "rate": {
        const st = rateOf(r);
        if (st === "none") return <span className="hn-muted">No rate posted</span>;
        if (st === "pro") return <span className="hn-muted" data-rate-pro>{RATES_PRO}</span>;
        if (st === "with")
          return (
            <span className="hn-two">
              <span>On file</span>
              <span className="hn-sub">With the company</span>
            </span>
          );
        if (st === "buy") return engCell(i, e, bundleLead(e) ?? "rate");
        return engCell(i, e, "rate");
      }
      case "hours": {
        const h = hoursOf(r);
        if (e.cells.hours?.s === "value") return <span className="hn-two"><span className="num">{h.text}</span><span className="hn-sub">a week</span></span>;
        return <span className={`hn-nw${h.known ? "" : " hn-muted"}`}>{h.text}</span>;
      }
      case "fit": {
        const f = fitOf(r, me);
        return (
          <span className="hn-two">
            <span className={`hn-fit hn-fit-${f.tier}`}>{f.label}</span>
            <span className="hn-sub hn-clip" title={f.why}>{f.tier ? f.why : "Refer it to a fractional"}</span>
          </span>
        );
      }
      case "way": {
        const w = wayOf(r, ways, first);
        return (
          <span className="hn-two">
            <span className={`hn-clip${w.has ? "" : " hn-muted"}`} title={w.text}>{w.text}</span>
            <span className="hn-sub hn-clip">{w.sub}</span>
          </span>
        );
      }
      case "status": {
        const st = statusOf(r, statusCtx);
        return (
          <span className="hn-two">
            <span className={`hn-st hn-st-${st.k}`}>{st.label}</span>
            {st.sub && <span className="hn-sub">{st.sub}</span>}
          </span>
        );
      }
      case "evidence": {
        if (!close) return <span className="wb-pill-gate">{evidencePlan()}</span>;
        const ev = closestOf(i.c.id);
        return ev ? (
          <span className="hn-two">
            <span>{ev.title || "Your case"}</span>
            <span className="hn-sub">
              {labelWords(ev.label)}
              {ev.same[0] ? ` · ${ev.same[0]}` : ""}
            </span>
          </span>
        ) : (
          <span className="hn-two">
            <span className="hn-muted">No close case</span>
            <span className="hn-sub">{evSummary && !evSummary.ready ? "No case ready yet" : "Evidence Bank"}</span>
          </span>
        );
      }
      case "sizeHq": {
        const s = sizeHq(i);
        return (
          <span className="hn-two">
            <span>{s.size}</span>
            <span className="hn-sub">{s.hq}</span>
          </span>
        );
      }
      case "past":
        return <span>{pastHires(i)}</span>;
      default:
        return null;
    }
  };

  /* ----- the lists linked by the same filters, and the foot ----- */
  const vocab: AskVocab = useMemo(() => ({ myFn: me.function ?? null, hasIcp }), [me.function, hasIcp]);
  const ask = (
    <AskBar
      variant="line"
      rows={1}
      label="Ask Merlin to filter these roles"
      placeholder="Ask Merlin: SaaS roles where I have a way in"
      vocab={vocab}
      where={(plan) => (plan.page === "hiring" ? "these roles, with these filters" : plan.where)}
      onGo={(plan, text) => {
        if (plan.page !== "hiring") return askGo(c, plan, text);
        t.setFilters(filtersFromAsk(plan.filters, !!plan.filters.icp));
      }}
    />
  );
  const filterN = activeCount(t.filters);
  /**
   * Every open role in every function, with no ideal client, filter or search on: that would be every open role on
   * Merlin, which a member never sees counted (owner decision 2026-12-13, lib/countRules.ts scopedCount). The member's
   * function, the ideal client, a filter, a search, Pitched and Closed lately are scoped and keep their counts.
   */
  const wide = !hc.icpOn && filterN === 0 && !t.query.trim();
  const wideNow = wide && (view === "all" || !myFn);
  const foot = footWords({ view, shown: rows.length, total: open.length, mine: mineN, myFn, filtered: filterN > 0 || chips.size > 0, pitched: pitchedN, icpOn: hc.icpOn, wide });
  const footGo = (to: HireView | "clear") => (to === "clear" ? (t.clearFilters(), setChips(new Set())) : setView(to));
  const scan = c.view.scan;
  // Any role on file, whatever the filters: "the first scan runs this week" only while Merlin has none at all.
  const scanWords = scanLine(scan ?? null, Math.max(open.length, hc.everyone.all.length, c.infos.some((i) => i.engs.some((e) => !!e.opened)) ? 1 : 0), fmtStamp);
  const opens = live.proOpens;
  const status = [
    first && opens
      ? opens.left > 0
        ? `Trial: ${opens.left} of ${opens.of} free opens left today`
        : cappedCount(opens.of)
      : wideNow && view !== "closed" && view !== "pitched"
        ? chips.size > 0
          ? words(rows.length)
          : ""
        : `${n(rows.length)} of ${words(base.length)} · ${n(rows.filter((r) => r.e && newThisWeek(r.e)).length)} new this week`,
    scanWords,
  ]
    .filter(Boolean)
    .join(" · ");
  // The tabs count what the list shows: with a quick filter on, the roles, companies and people in it (never 36 beside an empty list).
  // A quick filter never changes a tab's own count: the tab says "3 of 17" while one is on (QA audit FUNC-6).
  const chipped = chips.size > 0;
  const chipCos = chipped && view !== "closed" ? [...new Map(rows.map((r) => [r.i.c.id, r.i])).values()] : [];
  const openN = view === "closed" ? (myFn ? tabN.mine : tabN.all) : tabN[view];
  const ofWords = (shown: number, own: number) => (wideNow && view !== "closed" ? (chipped ? n(shown) : null) : chipped && view !== "closed" ? partOf(shown, own) : n(own));
  /** " · 12" beside a bottom tab, or nothing where the count would be every open role on Merlin. */
  const tabTail = (w: string | null) =>
    w == null ? null : (
      <>
        {" · "}
        <span className="num">{w}</span>
      </>
    );
  const bottom = (
    <div className="wb-bottom">
      <div role="tablist" aria-label="Lists with these filters" className="wb-bottom-tabs">
        <button type="button" role="tab" aria-selected={view !== "closed"} className={`wb-btab${view !== "closed" ? " on" : ""}`} onClick={() => view === "closed" && setView(myFn ? "mine" : "all")}>
          Open roles{tabTail(ofWords(rows.length, openN))}
        </button>
        <button type="button" role="tab" aria-selected={false} className="wb-btab" onClick={() => t.setRecordType("companies")}>
          Companies hiring{tabTail(ofWords(chipCos.length, t.typeCounts.companies))}
        </button>
        <button type="button" role="tab" aria-selected={false} className="wb-btab" onClick={() => t.setRecordType("people")}>
          People at these companies{tabTail(ofWords(chipCos.reduce((k, i) => k + i.people.length, 0), t.typeCounts.people))}
        </button>
        <button type="button" role="tab" aria-selected={view === "closed"} className={`wb-btab${view === "closed" ? " on" : ""}`} onClick={() => setView("closed")}>
          Closed in the last 30 days · <span className="num">{chipped && view === "closed" ? partOf(rows.length, closed.length) : n(closed.length)}</span>
        </button>
      </div>
      <span className="wb-status" aria-live="polite">
        {status}
      </span>
    </div>
  );

  /* ----- the header, the strip, the first visit's offer ----- */
  const title = current?.name ?? VIEW_TITLE(view, myFn);
  const header = (
    <ShellHeader
      crumbs={[
        { label: "Home", href: c.hrefOf("today"), go: () => c.openPage("today") },
        { label: "Hiring now", go: () => (setMode(null), closeAside()) },
      ]}
      title={title}
      phone={c.phone}
      onHome={() => c.openPage("today")}
      actions={c.headerActions}
      hosts={null}
    />
  );
  const strip = (
    <PageStrip page="hiring">
      {STRIP}
    </PageStrip>
  );
  const what = alertWhat(view === "all" && !first ? "all" : "mine", myFn, t.filters);
  const band = first && (
    <section className={`hn-band${anyAlert ? "" : " hn-band-ring"}`} aria-label="Alert for this view">
      {anyAlert ? (
        <>
          <span className="hn-band-t">
            <strong>Merlin is watching for you.</strong> New roles come to your email each week.
          </span>
          {rows[0] && (
            <button type="button" className="btn btn-pine hn-band-btn" onClick={() => (c.phone ? c.openCompany(rows[0].i.c.id, rows[0].key) : openRow(rows[0]))}>
              Look at the newest role
            </button>
          )}
        </>
      ) : (
        <>
          <span className="hn-band-t">
            <strong>Tell me when {what}.</strong> Free. Merlin checks job boards every week.
          </span>
          {aside !== "alert" && (
            <button type="button" className="btn btn-pine hn-band-btn" onClick={() => (myFn && view !== "mine" && setView("mine"), openAlert())}>
              Set up the alert
            </button>
          )}
        </>
      )}
    </section>
  );

  // Large workspaces get the first ranked page, never a partial count.
  const quickFilters = (["fresh", "rate", ...(hasIcp ? ["icp"] : [])] as HireChip[]).map(k =>
    <button type="button" key={k} className="wb-askchip" aria-pressed={chips.has(k)}
      onClick={() => {
        const next = new Set(chips);
        if (next.has(k)) next.delete(k); else next.add(k);
        setChips(next);
        setLimit(PAGE);
      }}>{CHIP_LABEL[k]}</button>);
  if (c.waiting && c.rolePage && !c.hiringComplete) {
    const query = roleQuery(t.filters, view === "all", sort, chips);
    return <PageShell template="list" legacy className="wb-host hn-host">
      {header}
      <div className="hn hn-paged">
        <h1 className="lt-title lt-title-own">Hiring now</h1>
        <div className="hn-controls">
          {myFn && <div role="tablist" aria-label="Views" className="hn-views">
            {(["mine", "all"] as const).map(v =>
              <button key={v} type="button" role="tab" aria-selected={view === v} className={`hn-vtab${view === v ? " on" : ""}`}
                onClick={() => setView(v)}>{v === "mine" ? myFn + " for me" : "All functions"}</button>)}
          </div>}
          <select aria-label="Sort open roles" value={sort} onChange={e => { setLimit(PAGE); setSort(e.target.value as HireSort); }}>
            {HIRE_SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          {quickFilters}
          {c.onNeedRoles && <button type="button" className="btn wb-askchip" disabled={loadingTools}
            onClick={() => { setLoadingTools(true); c.onNeedRoles?.(); }}>
            {loadingTools ? "Loading table…" : "Full table & alerts"}
          </button>}
        </div>
        <RoleResults key={query} query={query} onLimit={setLimit}
          restored={back && c.roleReturn === back ? back.data : undefined}
          onOpen={(row, data) => c.openRole?.(row, { filterKey, sort, chips: [...chips], key: row.key, limit, data })} />
      </div>
    </PageShell>;
  }

  /*
   * ----- the whole table on its way, or failed (trust audit, 2026-12-04) -----
   * Only a complete role snapshot can replace the table here. Ordinary first pages
   * omit companies, so their counts (including zero) cannot be shown.
   */
  if (c.waiting && !c.hiringComplete)
    return (
      <PageShell template="list" legacy className="wb-host hn-host">
        {header}
        <div className="wb hn">
          <h1 className="lt-title lt-title-own">Hiring now<span className="sr-only">: {title}</span></h1>
          <div className="wb-toolbar hn-toolbar" role="toolbar" aria-label="Table">
            <div role="tablist" aria-label="Views" className="hn-views">
              {(myFn ? (["mine", "all"] as HireView[]) : (["all"] as HireView[])).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} className={`hn-vtab${view === v ? " on" : ""}`} onClick={() => setView(v)}>
                  {v === "mine" ? `${myFn} for me` : "All functions"} · <Count n={null} />
                </button>
              ))}
            </div>
          </div>
          {c.fullFailed ? <ListFailed what="Open roles" retry={c.fullFailed} /> : <ListLoading line="Loading open roles" />}
        </div>
      </PageShell>
    );

  /* ----- phones: the card list, as today ----- */
  if (c.phone)
    return (
      <PageShell template="list" legacy className="wb-host hn-host">
        {header}
        <div className="hn-phone">
          {/* The page says its name on a phone too (audit 2026-12-09: it opened on a banner, with no heading). */}
          <h1 className="lt-title lt-title-own">Hiring now<span className="sr-only">: {title}</span></h1>
          {strip}
          {band}
          <div className="hn-phone-views" role="tablist" aria-label="Views">
            {(myFn ? (["mine", "all"] as HireView[]) : (["all"] as HireView[])).concat(pitchedN ? ["pitched"] : [], ["closed"]).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} className={`hn-vtab${view === v ? " on" : ""}`} onClick={() => setView(v)}>
                {v === "mine" ? `${myFn} for me` : v === "all" ? "All" : v === "pitched" ? "Pitched" : "Closed lately"}
              </button>
            ))}
          </div>
          {chips.size > 0 && <div className="hn-controls">{quickFilters}</div>}
          <p className="wb-icp-line">{foot.text}</p>
          <CardList type="engagements" rows={shownRows} me={me} onOpen={(r) => c.openCompany(r.i.c.id, r.key)} tab={view === "closed" ? "all" : "hiring"} />
          {rows.length > limit && (
            <button type="button" className="btn wb-more" onClick={() => setLimit((x) => x + PAGE)}>
              Show {Math.min(PAGE, rows.length - limit)} more
            </button>
          )}
          {closeHead && (
            <section className="hn-close" aria-labelledby="hn-close-h" data-close-group={closeRows.length}>
              {closeHead}
              <CardList type="engagements" rows={closeRows.slice(0, PAGE)} me={me} onOpen={(r) => c.openCompany(r.i.c.id, r.key)} tab="hiring" />
            </section>
          )}
          {netGroup}
          {canAlert && (
            <button type="button" className="btn hn-phone-alert" onClick={() => openAlert()}>
              {alertOn ? "Alert on for this view" : "Save as alert"}
            </button>
          )}
          {aside === "alert" && (
            <div className="hn-phone-sheet">
              <AlertPanel
                title={alertTitle(view, myFn, t.filters)}
                defaultName={alertName(view, myFn, t.filters)}
                keeps={alertKeeps(view, myFn, t.filters)}
                existing={savedHere}
                others={roleLists(me.savedViews ?? [], savedHere?.place ?? here)}
                first={first}
                free={live.plan?.tier === "free"}
                onSave={saveAlert}
                onOff={alertOff}
                onOther={(v, on) => void otherAlert(v, on)}
                onClose={() => setAside(null)}
                onSlack={() => c.openPage("integrations")}
                onAlerts={() => c.openPage("alerts")}
              />
            </div>
          )}
        </div>
        {aside !== "alert" && (
          <button type="button" className="btn btn-volt tp-fab" onClick={() => c.openAdd()}>
            <IconPlus size={18} /> Add what you know
          </button>
        )}
      </PageShell>
    );

  /* ----- wider screens: the workbench ----- */
  const views: HireView[] = [...(myFn ? (["mine"] as HireView[]) : []), "all", ...(pitchedN || view === "pitched" ? (["pitched"] as HireView[]) : [])];
  const viewN = (v: HireView) => tabN[v];
  // With the member's function lifted out of the ideal client, the two tabs count different things: the second one says which.
  const viewLabel = (v: HireView) => (v === "mine" ? `${myFn} for me` : v === "all" ? (liftOn && hc.icpOn ? "All functions, in your ideal client" : "All functions") : "Pitched");
  const pill = (on: boolean) => `hn-pill${on ? " on" : ""}`;
  const icpParts = hasIcp ? icpLabel(me.icp).split(" · ") : [];
  // The ideal client's line: how many of every open role fit it, the same count whether its filter is on or off.
  const fitN = hasIcp ? hc.fit.all.length : 0;
  const picked = shownRows.filter((r) => selected.has(r.key));
  const drawer =
    aside === "alert" ? (
      <AlertPanel
        key={here}
        title={alertTitle(view, myFn, t.filters)}
        defaultName={alertName(view, myFn, t.filters)}
        keeps={alertKeeps(view, myFn, t.filters)}
        existing={savedHere}
        others={roleLists(me.savedViews ?? [], savedHere?.place ?? here)}
        first={first}
        free={live.plan?.tier === "free"}
        onSave={saveAlert}
        onOff={alertOff}
        onOther={(v, on) => void otherAlert(v, on)}
        onClose={() => setAside(null)}
        onSlack={() => c.openPage("integrations")}
        onAlerts={() => c.openPage("alerts")}
      />
    ) : aside === "role" && cur ? (
      <RoleDrawer
        key={cur.key}
        r={cur}
        me={live}
        status={statusOf(cur, statusCtx)}
        way={wayOf(cur, ways, first)}
        inPipe={pipe.has(cur.i.c.id)}
        close={close}
        onClose={closeAside}
        onOpenRecord={() => c.openCompany(cur.i.c.id, cur.key)}
        onNote={() => draft([cur])}
        onPipeline={() => (pipe.has(cur.i.c.id) ? c.openPage("pipeline") : void toPipeline([cur]))}
        onPass={() => setPasses([cur])}
        onAddPerson={() => c.openAdd({ companyId: cur.i.c.id, mode: "person" })}
        onWay={() => (!cur.i.c.hidden && wayOf(cur, ways).has && ways?.get(cur.i.c.id)?.via ? openWay(cur.i.c.id) : c.openPage("warm"))}
        onRates={() => c.openPage("rates")}
        line={line && line.key === cur.key ? line : null}
      />
    ) : null;

  return (
    <PageShell template="list" legacy className="wb-host hn-host">
      {header}
      <div className="wb hn">
        <h1 className="lt-title lt-title-own">Hiring now<span className="sr-only">: {title}</span></h1>
        {strip}
        <div className="wb-toolbar hn-toolbar" role="toolbar" aria-label="Table">
          <div role="tablist" aria-label="Views" className="hn-views">
            {views.map((v) => (
              <button key={v} type="button" role="tab" data-view={v} data-count={v === "all" && wide ? undefined : viewN(v)} aria-selected={view === v} className={`hn-vtab${view === v ? " on" : ""}`} onClick={() => setView(v)}>
                {viewLabel(v)}
                {/* All functions with nothing on is every open role on Merlin: no count (owner decision 2026-12-13). */}
                {!(v === "all" && wide) && (
                  <>
                    {" · "}
                    <span className="num">{n(viewN(v))}</span>
                  </>
                )}
              </button>
            ))}
          </div>
          <button type="button" className="wb-tb m-btn m-btn-secondary m-btn-sm" aria-expanded={panel === "cols"} onClick={() => setPanel(panel === "cols" ? null : "cols")}>
            {cols.length} of {allCols.length} columns
          </button>
          {!(wideNow && view !== "closed" && view !== "pitched" && !chips.size) && (
            <span className="wb-tb-quiet num">{wideNow && view !== "closed" && view !== "pitched" ? words(rows.length) : `${n(rows.length)} of ${words(base.length)}`}</span>
          )}
          <button ref={filterRef} type="button" className={`m-btn m-btn-secondary m-btn-sm wb-tb${filterN ? " on" : ""}`} aria-haspopup="dialog" aria-expanded={panel === "filter"} onClick={() => setPanel(panel === "filter" ? null : "filter")}>
            <IconFilter size={14} /> Filter{filterN ? ` · ${filterN}` : ""}
          </button>
          <button type="button" className="wb-tb m-btn m-btn-secondary m-btn-sm" aria-expanded={panel === "sort"} onClick={() => setPanel(panel === "sort" ? null : "sort")}>
            <span>
              Sort<span className="wb-tb-sub">: {colSort.words ?? HIRE_SORTS.find((s) => s.key === sort)?.label.toLowerCase().replace("hq", "HQ").replace("a to z", "A to Z")}</span>
            </span>
          </button>
          <span className="wb-tb-sp" />
          {canAlert && (
            <button type="button" className={`m-btn m-btn-secondary m-btn-sm wb-tb hn-alert-btn${alertOn ? " on" : ""}`} aria-expanded={aside === "alert"} onClick={openAlert}>
              {alertOn ? `Alert on · ${savedHere?.alert?.slack ? "email and Slack" : "weekly email"}` : "Save as alert"}
            </button>
          )}
        </div>
        {panel === "filter" && filterRef.current && (
          <Anchored anchor={filterRef.current} width={340} onClose={() => setPanel(null)} className="wb-pop wb-filterpop" label="Filters">
            <FilterPanel f={t.filters} setF={(f) => t.setFilters(f)} facets={t.facets} me={me} />
          </Anchored>
        )}
        {panel === "cols" && (
          <section className="hn-panel" aria-label="Columns">
            <strong>Add a column</strong>
            {allCols
              .filter((x) => !HIRING_DEFAULT_COLS.includes(x.id))
              .map((x) => (
                <button key={x.id} type="button" aria-pressed={extras.includes(x.id)} className={pill(extras.includes(x.id))} onClick={() => toggleCol(x.id)}>
                  {x.label} · {x.id === "evidence" ? (close ? evidencePlan() : `${evidencePlan()}${evidencePlan() === SOON_TAG ? "" : " plan"}`) : "free"}
                </button>
              ))}
            <span className="hn-panel-t">
              Who is hiring opens with the company. Show it one role at a time in the drawer, or run it on a whole list in{" "}
              <button type="button" className="tp-flink" onClick={() => t.setRecordType("companies")}>
                Companies
              </button>
              . What a rate should be is in{" "}
              <button type="button" className="tp-flink" onClick={() => c.openPage("rates")}>
                Rate benchmarks
              </button>
              .
            </span>
          </section>
        )}
        {panel === "sort" && (
          <section className="hn-panel" aria-label="Sort" role="radiogroup">
            <strong>Sort by</strong>
            {HIRE_SORTS.map((s) => (
              <button key={s.key} type="button" role="radio" aria-checked={!colSort.key && sort === s.key} className={pill(!colSort.key && sort === s.key)} onClick={() => setSort(s.key)}>
                {s.label}
              </button>
            ))}
            <span className="hn-panel-t">Best fit puts your function, industries and company size first, and says why under each chip.</span>
          </section>
        )}
        {!first && hasIcp && view !== "closed" && !lift && (
          <div className="hn-icp" role="group" aria-label="Your ideal client">
            <span>{t.filters.icp ? "Showing only your ideal client:" : "Showing everyone. Your ideal client:"}</span>
            {icpParts.map((p) => (
              <span key={p} className="hn-keep">
                {p}
              </span>
            ))}
            <span>
              {n(fitN)} open {fitN === 1 ? "role fits" : "roles fit"} it{myFn && view === "all" && t.filters.icp && !hc.mine.length && hc.everyone.mine.length ? `, none of them in ${myFn}` : ""}.
            </span>
            <button type="button" className="hn-mini" aria-pressed={t.filters.icp} onClick={() => t.setFilters({ ...t.filters, icp: !t.filters.icp })}>
              {t.filters.icp ? "Show everyone" : "Show only these"}
            </button>
            <button type="button" className="tp-flink" onClick={c.openProfile}>
              Edit ideal client
            </button>
          </div>
        )}
        {first && (
          <div className="hn-icp">
            <span>{view === "mine" ? "Already filtered to your function, from your profile:" : "You are looking past your function:"}</span>
            <span className="hn-keep">{view === "mine" && myFn ? `Function: ${myFn}` : "Every function"}</span>
            <span>
              {myFn
                ? `${words(listedMine, "mine")}, ${n(freshMine)} new this week. ${wide ? "More" : n(open.length - mineN)} in other functions${hc.icpOn ? " in your ideal client" : ""}.`
                : wide
                  ? "Every open role on file, in every function."
                  : `${words(open.length, "all")}, ${n(freshMine)} new this week.`}
            </span>
            <button type="button" className="tp-flink" onClick={c.openProfile}>
              Change your ideal client
            </button>
          </div>
        )}
        {band}
        {lift && (
          <div className="hn-icp">
            <span>
              None of the {n(lift.length)} open {myFn} roles fit your ideal client right now. Here they all are.
              {open.length ? ` ${n(open.length)} ${open.length === 1 ? "role" : "roles"} in other functions fit it, under All functions.` : ""}
            </span>
            <button type="button" className="tp-flink" onClick={() => setFitOnly(true)}>
              Only my ideal client
            </button>
          </div>
        )}
        <div className="wb-ask">
          {ask}
          {(["fresh", "rate", "path", ...((first || chips.has("icp")) && hasIcp ? (["icp"] as HireChip[]) : [])] as HireChip[]).map((k) => (
            <button
              key={k}
              type="button"
              className="wb-askchip"
              aria-pressed={chips.has(k)}
              onClick={() =>
                setChips((s) => {
                  const nx = new Set(s);
                  if (nx.has(k)) nx.delete(k);
                  else nx.add(k);
                  return nx;
                })
              }
            >
              {CHIP_LABEL[k]}
            </button>
          ))}
          <button type="button" className="tp-flink hn-find" onClick={() => c.openPage("find")}>
            Search every company
          </button>
        </div>
        {picked.length > 0 && (
          <SelectionBar
            type="engagements"
            rows={picked}
            onClear={() => setSelected(new Set())}
            onPipeline={() => void toPipeline(picked)}
            onNotes={() => draft(picked)}
            onPass={() => setPasses(picked)}
            extra={
              <button type="button" className="wb-sel-btn" onClick={() => (markSeen(picked.map((r) => r.e!.id)), setSelected(new Set()))}>
                Mark as seen
              </button>
            }
          />
        )}
        <div className="wb-body">
          <section aria-label="Open roles" className="wb-main">
            {t.listWaits && !c.hiringComplete ? (
              <Loading line="Loading every open role" mark="list" shape="table" />
            ) : rows.length ? (
              <Workbench
                type="engagements"
                rows={shownRows}
                cols={cols}
                mine={myFn}
                selected={selected}
                onPick={(key, on) =>
                  setSelected((s) => {
                    const nx = new Set(s);
                    if (on) nx.add(key);
                    else nx.delete(key);
                    return nx;
                  })
                }
                onPickAll={(on) => setSelected(on ? new Set(shownRows.map((r) => r.key)) : new Set())}
                onOpen={openRow}
                sort={sort === "best" ? "best" : sort === "fn" ? "fn" : sort === "employees" ? "employees" : "newest"}
                onSort={(s) => setSort(hireSortOf(s))}
                sorter={colSort}
                onAddColumn={() => setPanel(panel === "cols" ? null : "cols")}
                cell={cell}
                rowClass={(r) => (r.key === sel && aside === "role" ? "hn-cur" : "")}
              />
            ) : (
              <div className="wb-empty-list">
                <strong>{emptyWords({ view, myFn, filtered: filterN > 0 || chips.size > 0, all: base.length })}</strong>
                {chips.size > 0 && base.length > 0 ? (
                  <button type="button" className="tp-flink" onClick={() => setChips(new Set())}>
                    Clear {chips.size === 1 ? "filter" : "filters"}
                  </button>
                ) : (
                  filterN > 0 && (
                    <button type="button" className="tp-flink" onClick={() => footGo("clear")}>
                      Clear filters
                    </button>
                  )
                )}
                {canAlert && !alertOn && (
                  <button type="button" className="tp-flink" onClick={openAlert}>
                    Get an alert when {alertWhat(view, myFn, t.filters)}
                  </button>
                )}
              </div>
            )}
            {rows.length > limit && (
              <button type="button" className="btn wb-more" onClick={() => setLimit((x) => x + PAGE)}>
                Show {Math.min(PAGE, rows.length - limit)} more
              </button>
            )}
            {closeHead && (
              <section className="hn-close" aria-labelledby="hn-close-h" data-close-group={closeRows.length}>
                {closeHead}
                <Workbench
                  type="engagements"
                  rows={closeSort.rows.slice(0, PAGE)}
                  cols={cols}
                  mine={myFn}
                  selected={selected}
                  onPick={(key, on) =>
                    setSelected((x) => {
                      const nx = new Set(x);
                      if (on) nx.add(key);
                      else nx.delete(key);
                      return nx;
                    })
                  }
                  onPickAll={(on) => setSelected((x) => (on ? new Set([...x, ...closeSort.rows.slice(0, PAGE).map((r) => r.key)]) : new Set()))}
                  onOpen={openRow}
                  sort={sort === "best" ? "best" : sort === "fn" ? "fn" : sort === "employees" ? "employees" : "newest"}
                  onSort={(s) => setSort(hireSortOf(s))}
                  sorter={closeSort}
                  onAddColumn={() => setPanel(panel === "cols" ? null : "cols")}
                  cell={cell}
                  rowClass={(r) => (r.key === sel && aside === "role" ? "hn-cur" : "")}
                />
              </section>
            )}
            {netGroup}
            <div className="hn-foot" hidden={!foot.text && !foot.go}>
              <span>{foot.text}</span>
              {foot.go && (
                <button type="button" className="hn-mini m-btn m-btn-ghost m-btn-sm" onClick={() => footGo(foot.go!.to)}>
                  {foot.go.label}
                </button>
              )}
              <span className="wb-tb-sp" />
              <button type="button" className="hn-earn" data-earn="1 credit" aria-label="Know of a role that is not here? Add it, plus 1 credit" onClick={() => c.openAdd({ mode: "engagement" })}>
                Know of a role that is not here? Add it
              </button>
            </div>
          </section>
          {drawer}
        </div>
        {bottom}
      </div>
      {notes[0] &&
        (() => {
          const r = notes[0];
          const m = moveFor(r);
          const next = () => setNotes((x) => x.slice(1));
          const sent = () => void pipelineAct({ type: "pipeline.sent", companyId: r.i.c.id, from: "record", ...moveSent(m) });
          return (
            <NoteSheet
              key={r.key}
              m={m}
              row={{ id: r.i.c.id, kinds: ["role"], lines: [] }}
              me={live}
              onClose={next}
              onUsed={sent}
              onSent={() => (sent(), setLine({ key: r.key, text: "Pitched today. It is in your pipeline as Sent.", go: { label: "Open pipeline", do: () => c.openPage("pipeline") } }), next())}
              onClaude={next}
              sentLabel={notes.length > 1 ? `Mark as pitched, next of ${notes.length}` : "Mark as pitched"}
            />
          );
        })()}
      {passes[0] && <PassSheet key={passes[0].key} company={passes[0].i.c.id} role={passes[0].e?.id ?? null} from="role" infos={c.infos} onClose={() => setPasses((p) => p.slice(1))} />}
    </PageShell>
  );
}
