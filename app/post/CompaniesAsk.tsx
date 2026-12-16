"use client";

/**
 * Companies' Ask Merlin bar (owner, 2026-12-15: Find was retired and its plain-words search moved here). One full-width
 * line where the member says what they want ("SaaS under 500 people hiring a sales leader"); the rules (lib/ask.ts)
 * show what it sets as chips before anything happens, and Search sets Companies' own filters, so every part stays
 * editable in its filter panel. A company typed by its name or website opens that company; another kind of list
 * (People, Seats, open roles, Lookalikes) opens its own page with the filters set (shell/pages.tsx askGo).
 *
 * Drawn at the top of Companies in the new design (ui3/Targets.tsx) and on the Companies workbench
 * (shell/workbenchPage.tsx). Nothing here spends a credit.
 */
import { useMemo, useState } from "react";
import { emptyPlan, type AskPlan, type AskVocab } from "@/lib/ask";
import { AskBar } from "./AskBar";
import { encodeFilters, icpEmpty } from "./model";
import { filtersFromAsk } from "./find/findModel";
import { rememberAsk } from "./askMemory";
import { askGo, listGo, lookupGo, openCompanies, useApp, type AppCtx } from "./shell/pages";
import { looksLikeFullName } from "../ui/find";
import "./companiesAsk.css";

/** The words last searched, so the bar still says them on the list they set (the page remounts it with them). */
let lastAsk = "";

/** An answer Companies sets on itself: a list of companies with filters the table has. */
export const askHere = (plan: AskPlan) => plan.page === "find" && plan.kind === "companies" && !plan.company && !plan.filters.wayIn && !plan.filters.inPipeline;

/** What the workbench applies on itself (CompaniesWorkbench applyAsk). */
export type CompaniesApply = (plan: AskPlan) => void;

/**
 * Where an answer goes from Companies. Filters for companies: set here (`apply`, the workbench on screen) or on the
 * table's place (the full table opens with them). Nothing to set: whole names and websites open that company, other
 * words search the list. Anything else: where Ask says (askGo).
 */
export function companiesAskGo(c: AppCtx, plan: AskPlan, text: string, apply?: CompaniesApply) {
  if (emptyPlan(plan)) {
    if (looksLikeFullName(text)) return void lookupGo(c, text);
    c.table.setQuery(text);
    return openCompanies(c);
  }
  if (!askHere(plan)) return askGo(c, plan, text);
  if (apply) return apply(plan);
  listGo(c, plan);
}

export function CompaniesAsk({ apply }: { apply?: CompaniesApply }) {
  const c = useApp();
  const [said, setSaid] = useState(lastAsk);
  const vocab: AskVocab = useMemo(() => ({ myFn: c.me.function ?? null, hasIcp: !icpEmpty(c.me.icp) }), [c.me.function, c.me.icp]);
  return (
    <div className="ca-bar" data-companies-ask>
      <svg className="ca-ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <AskBar
        key={said}
        variant="bar"
        rows={1}
        goLabel="Search"
        label="Ask Merlin: describe the companies you want, or type a company's name"
        initial={said}
        placeholder={c.phone ? "SaaS hiring a sales leader" : "Ask Merlin: SaaS under 500 people hiring a sales leader, or a company's name"}
        vocab={vocab}
        onGo={(plan, text) => {
          lastAsk = text;
          setSaid(text);
          // The table's chips say which words this search didn't use, while its filters stay as it set them.
          rememberAsk(encodeFilters(filtersFromAsk(plan.filters, false)), plan.unknown);
          companiesAskGo(c, plan, text, apply);
        }}
      />
    </div>
  );
}
