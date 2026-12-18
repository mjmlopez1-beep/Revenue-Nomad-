"use client";

import { PageShell } from "../ui3/frames";

/**
 * The Companies workbench as the page registry mounts it (shell/pages.tsx companies2), loaded on
 * its own so the old look carries none of its code. Its view, filters and sort are the table's own
 * (AppCtx TableCtx), so the address, a saved list opened from Home or Alerts, and the breadcrumb
 * follow it. Companies' Ask Merlin bar (CompaniesAsk.tsx, Find's plain-words search since Find was
 * retired on 2026-12-15) sets them here, or opens the page an answer names.
 */
import { useState } from "react";
import { CompaniesAsk } from "../CompaniesAsk";
import { filtersFromAsk } from "../find/findModel";
import { CompaniesWorkbench } from "../workbench/CompaniesWorkbench";
import { askColumns } from "../workbench/columns";
import { firstOf, ownOf } from "../firstVisit";
import { stripGone, useApp } from "./pages";

export function WorkbenchPage() {
  const c = useApp();
  const t = c.table;
  const [first] = useState(() => firstOf("companies", ownOf("companies", c.me)).first);
  const list = t.views.find((v) => v.id === t.currentView) ?? null;
  return (
    <PageShell template="list" legacy className="wb-host">
      <CompaniesWorkbench
        view={c.view}
        infos={c.infos}
        me={c.me}
        openCompany={c.openCompany}
        openPage={(p) => c.openPage(p)}
        refresh={() => void c.refresh()}
        network={c.network}
        onEditIcp={c.openProfile}
        first={first}
        stripOff={(k) => stripGone(c, k)}
        onStripOff={(k) => c.start.dismissStrip(k)}
        bind={{ tab: t.tab, setTab: t.setTab, filters: t.filters, setFilters: t.setFilters, sort: t.sortPicked, setSort: t.setSort, listName: list?.name ?? null, listCols: list?.cols ?? null }}
        // Sells to set from Ask shows its column too, so each row says who it sells to.
        askBar={(apply) => <CompaniesAsk apply={(plan) => apply({ filters: filtersFromAsk(plan.filters, !!plan.filters.icp), ...(plan.sort ? { sort: plan.sort as typeof t.sort } : {}), cols: [...askColumns(plan.cols), ...(plan.filters.sellsTo?.length ? ["sellsTo"] : [])] })} />}
      />
    </PageShell>
  );
}
