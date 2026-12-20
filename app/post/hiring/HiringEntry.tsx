"use client";

import dynamic from "next/dynamic";
import { useState, useEffect } from "react";
import { useApp } from "../shell/pages";
import { ShellHeader } from "../shell/Header";
import { PageShell } from "../ui3/frames";
import { namedFn, icpEmpty } from "../model";
import { roleQuery, ROLE_PAGE_SIZE as PAGE } from "./roleQuery";
import { RoleResults } from "./RoleResults";
import { CHIP_LABEL, HIRE_SORTS, hireSortOf, type HireChip, type HireSort } from "./hiringModel";
import "../workbench/workbench.css";
import "./hiring.css";

export type ListingState = { limit: number; chips: Set<HireChip>; sort: HireSort };
const Advanced = dynamic(() => import("./HiringNow").then(m => m.HiringNow), {
  ssr:false, loading: () => <span role="status">Loading table…</span>,
});

// Keep the interactive list independent of the advanced table, drawers,
// workflow editors and network subscriptions until the member asks for them.
export function HiringNow() {
  const c = useApp();
  const t = c.table;
  const me = c.me;
  const myFn = namedFn(me.function);
  const hasIcp = !icpEmpty(me.icp);
  const view = t.allFns || !myFn ? "all" : "mine";
  const filterKey = roleQuery(t.filters, view === "all", "newest");
  const [paged] = useState(!!(c.waiting && c.rolePage && !c.hiringComplete));
  const [back] = useState(() => paged && c.roleReturn?.filterKey === filterKey ? c.roleReturn : undefined);
  const [chips, setChips] = useState<Set<HireChip>>(() => new Set(back?.chips));
  const [sort, setSortRaw] = useState<HireSort>(() => back?.sort ?? hireSortOf(t.sortPicked));
  const [loadingTools, setLoadingTools] = useState(false);
  const [limit, setLimit] = useState(back?.limit ?? PAGE);
  useEffect(() => {
    if (!back) return;
    c.clearRoleReturn?.();
    const frame = requestAnimationFrame(() => {
      document.querySelector(`.hn-host [data-row="${CSS.escape(back.key)}"]`)?.scrollIntoView({ block:"center" });
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!c.waiting || !c.rolePage || c.hiringComplete)
    return <Advanced listing={paged ? {limit, chips, sort} : undefined} />;
  const setView = (v: "all" | "mine") => { setLimit(PAGE); t.setAllFns?.(v === "all"); };
  const setSort = (s: HireSort) => {
    setSortRaw(s);
    if (t.sorts.some(x => x.key === s)) t.setSort(s);
  };
  const header = <ShellHeader crumbs={[
    { label:"Home", href:c.hrefOf("today"), go: () => c.openPage("today") },
    { label:"Hiring now", go: () => window.scrollTo(0,0) },
  ]} title={view === "mine" ? myFn + " roles for me" : "All open roles"}
    phone={c.phone} onHome={() => c.openPage("today")} actions={c.headerActions} hosts={null} />;
  // Large workspaces get the first ranked page, never a partial count.
  const quickFilters = (["fresh", "rate", ...(hasIcp ? ["icp"] : [])] as HireChip[]).map(k =>
    <button type="button" key={k} className="wb-askchip" aria-pressed={chips.has(k)}
      onClick={() => {
        const next = new Set(chips);
        if (next.has(k)) next.delete(k); else next.add(k);
        setChips(next);
        setLimit(PAGE);
      }}>{CHIP_LABEL[k]}</button>);
  {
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

}
