"use client";

/**
 * Find: where a member builds a list (redesigned 2026-12-11 as a clean search). A kind switcher (Companies,
 * People, Seats, Open roles, Fractionals, Lookalikes), one full-width search bar that sets the filters
 * (Ask Merlin, lib/ask.ts rules), quick picks under it, one row with the ideal client and the filters on,
 * and a Filters drawer with every filter and a live count on every value, full-width results that spend
 * nothing and never shows a locked name, the save step (list name, how many, add data now with its
 * cost per row and the total, the alert), and "one company in mind?": look it up by its full name or
 * website (the find_company rules, app/ui/find.ts), or add it by its website (Add what you know).
 *
 * The first visit starts from the ideal client (the pill on) and says so. Lookalikes is the last
 * kind (BUILD_PLAN part 8): companies like the member's past clients.
 *
 * Mounted by the page registry (shell/pages.tsx FindP, page key "find"), under the shell's header
 * and breadcrumb. Props are explicit; actions go through UiCtx (act, unlockMany, openAdd) as every
 * page's do. The save step's "Add data now" is priced by the server's quote (workbench/quote.ts)
 * and runs as the workbench's bulk runs do (workbench/run.ts): one quote, one button.
 */
import { Loading } from "../states";
import { Count } from "../loadState";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { FractionalRec, FractionalsView, Me, SavedViewRec, UnlockQuote } from "@/lib/tableTypes";
import { COMPANY_PRICE } from "@/lib/tableFields";
import type { AskPlan, AskVocab } from "@/lib/ask";
import { AskBar } from "../AskBar";
import { planKind } from "../display";
import { useLayer, useUi, type AppPage, type Ui } from "../ui";
import { IconLock, TileLogo, useToast, type Action, type ToastFn } from "../../ui/shared";
import { findCompany, type Found } from "../../ui/find";
import { usePipeline } from "../pipelineStore";
import { useGetIn } from "../network/useWays";
import { openWay } from "../network/useWays";
import {
  EMPTY_FILTERS, activeCount, clearedFilters, icpEmpty, icpLabel, likeCountryWords, setFilterSets, sortsFor, viewName,
  type CoInfo, type Filters, type Row, type SortKey,
} from "../model";
import {
  HEADS, KIND_LABEL, KIND_TYPE, NOTES, deciderRefs, filterGroups, filtersFromAsk, findRun, fractionalRow, icpLine, icpSplit, icpSplitWords, insideStats, listPlace, nounOf, previewRow, quickGroups, runCompanies, saveCost,
  type FilterValue, type FindKind, type PreviewRow,
} from "./findModel";
import { alertWords, kindOfList, listAct, listsOf } from "./lists";
import { listenFindStart, takeFindStart, type FindStart } from "./start";
import { appDeps, fetchQuote, quoteWords } from "../workbench/quote";
import { runUnlock } from "../workbench/run";
import { defaultSeeds, profileOf, profileWords, rankLike, seedMatches, traitChips, withoutTrait, type LikeRow } from "./lookalikes";
import type { LikeTrait } from "../model";
import { SortHeader, sorterOf, useSortState, type SortCol, type SortStore } from "../../ui/sortable";
import "./find.css";
import { FIND_SAY } from "@/lib/priceWords";

/** The kinds in the switcher, Lookalikes last (the owner's "reverse engineer what works into a target account list"). */
const KINDS: FindKind[] = ["companies", "people", "seats", "roles", "fractionals", "lookalikes"];
const PREVIEW = 8;

export interface FindProps {
  me: Me;
  infos: CoInfo[];
  /** The whole table is still on its way. */
  waiting: boolean;
  /** The member's first visit here (none of their own lists yet): starts from the ideal client and says so. */
  first: boolean;
  openCompany: (id: string) => void;
  /** Open a saved view (or a list just saved) in the table. */
  openList: (v: SavedViewRec) => void;
  openPage: (p: AppPage) => void;
  /** Your profile (to change the ideal client). */
  onProfile: () => void;
  /** "What Find is for" is still showing (not dismissed: Profile.stripsOff), and dismissing it. */
  stripOn: boolean;
  onStripOff: () => void;
  /** Email is switched on for the app (View.email): saved searches name the weekly email only when it is. */
  emailOn?: boolean;
}

const word = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function useDirectory(on: boolean): FractionalRec[] | null {
  const [d, setD] = useState<FractionalRec[] | null>(null);
  useEffect(() => {
    if (!on || d) return;
    let live = true;
    void fetch("/api/table?fractionals=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: FractionalsView | null) => live && j && setD(j.records ?? []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [on, d]);
  return d;
}

export function Find(p: FindProps) {
  const ui = useUi();
  const toast = useToast();
  const { me, infos } = p;
  const hasIcp = !icpEmpty(me.icp);
  const [kind, setKind] = useState<FindKind>("companies");
  const [f, setF] = useState<Filters>(() => ({ ...EMPTY_FILTERS, icp: hasIcp }));
  const [step, setStep] = useState<"filter" | "browse" | "lookup" | "save">("filter");
  const [panel, setPanel] = useState<"" | "saved">("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("best");
  // The preview's header sort, kept here so the Sort menu clears it (and says so while it is on).
  const pvSort = useSortState(`find.${kind}`);
  const [lookText, setLookText] = useState("");
  const [askText, setAskText] = useState("");
  // Lookalikes: the seed companies (null: the member's seats) and the traits taken off.
  const [seeds, setSeeds] = useState<string[] | null>(null);
  const [traitsOff, setTraitsOff] = useState<LikeTrait[]>([]);
  // What another page sent: an Ask plan to set, or a company to look up.
  const startWith = (s: FindStart) => {
    if ("plan" in s) applyPlan(s.plan, s.text);
    else if ("lookup" in s) (setLookText(s.lookup), setStep("lookup"));
    else if ("kind" in s) setKind(s.kind);
    else setStep(s.step);
  };
  useEffect(() => {
    const s = takeFindStart();
    if (s) startWith(s);
    // Already on Find: "/" (or Ask from elsewhere on the page) opens the lookup here, focused by the shell.
    return listenFindStart(startWith);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The member's own sets: the pipeline's companies, and the ones they have a way into (RN_GOOGLE).
  const pipe = usePipeline(true).view;
  const getIn = useGetIn();
  useEffect(() => {
    setFilterSets({ pipeline: pipe ? pipe.entries.filter((e) => !["lost", "notnow", "quiet"].includes(e.stage)).map((e) => e.company) : null });
  }, [pipe]);
  useEffect(() => {
    setFilterSets({ wayIn: getIn.data ? getIn.data.rows.filter((r) => r.best !== null).map((r) => r.id) : null });
  }, [getIn.data]);
  const sets = { pipeline: !!pipe, wayIn: getIn.off || (getIn.failed && !getIn.data) ? ("off" as const) : !!getIn.data };

  const directory = useDirectory(kind === "fractionals");
  const byId = useMemo(() => new Map(infos.map((i) => [i.c.id, i])), [infos]);
  const seedIds = useMemo(() => seeds ?? defaultSeeds(infos, me), [seeds, infos, me]);
  const seedInfos = useMemo(() => seedIds.map((id) => byId.get(id)).filter((i): i is CoInfo => !!i), [seedIds, byId]);
  const likeAll = useMemo(() => profileOf(seedInfos, me.ideal?.dropped), [seedInfos, me.ideal?.dropped]);
  const like = useMemo(() => traitsOff.reduce((t, k) => withoutTrait(t, k), likeAll), [likeAll, traitsOff]);
  // The filters the run reads: on Lookalikes, the profile is one of them.
  const fx = useMemo<Filters>(() => (kind === "lookalikes" ? { ...f, like, icp: false } : f.like.length ? { ...f, like: [] } : f), [kind, f, like]);
  const df = useDeferredValue(fx);
  const dq = useDeferredValue(q.trim());
  const run = useMemo(() => (p.waiting || (kind === "lookalikes" && !like.length) ? null : findRun(kind, infos, me, df, dq, sort, directory)), [p.waiting, kind, infos, me, df, dq, sort, directory, like.length, sets.pipeline, sets.wayIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranked = useMemo(() => (kind === "lookalikes" && run ? new Map(rankLike(run.rows.slice(0, 200), like, seedInfos).map((x) => [x.row.key, x])) : null), [kind, run, like, seedInfos]);
  const groups = useMemo(() => (run ? filterGroups(fx, run.facets, me, sets) : []), [run, fx, me, sets.pipeline, sets.wayIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const quick = useMemo(() => quickGroups(groups, f, me, p.first), [groups, f, me, p.first]);
  const vocab: AskVocab = useMemo(() => ({ myFn: me.function ?? null, hasIcp }), [me.function, hasIcp]);
  const noun = (n: number) => nounOf(kind, n);
  // With the ideal client on, the count is the companies that fit it and the ones that might: said apart, so it never reads as a second "fit" count.
  const split = useMemo(() => (run && kind === "companies" ? icpSplit(run.rows, df, me) : null), [run, kind, df, me]);
  const found = run?.n ?? 0;
  const lists = listsOf(me);

  function applyPlan(plan: AskPlan, text: string) {
    setAskText(text);
    if (plan.company) {
      setLookText(plan.company);
      setStep("lookup");
      return;
    }
    if (plan.page === "find" || plan.page === "hiring") setKind(plan.page === "hiring" ? "roles" : plan.kind);
    setF(filtersFromAsk(plan.filters, !!plan.filters.icp));
    if (plan.sort) setSort(plan.sort as SortKey);
    setStep("filter");
  }

  // The pane's other steps (All filters, Look up or add a company, Save the list) are panels on the one overlay system:
  // focus goes in, Escape goes back to the filters, focus returns to the button that opened it. Not modal: the preview
  // beside it stays usable. Another tab is another list, so a panel closes with it (QA audit 2026-12-10, UX-1).
  const paneRef = useRef<HTMLElement>(null);
  const lastStep = useRef(step);
  if (step !== "filter") lastStep.current = step;
  useLayer(paneRef, {
    on: step !== "filter",
    onEscape: () => setStep("filter"),
    tab: "free",
    first: (root) => root.querySelector<HTMLElement>('input[type="text"], input[type="search"], input[type="url"], input:not([type]), textarea'),
    restore: () => document.querySelector<HTMLElement>(lastStep.current === "browse" ? ".fd-filtersbtn" : lastStep.current === "save" ? ".fd-savebtn" : ".fd-tbtn"),
  });

  const kinds = KINDS.map((k) => (
    <button key={k} type="button" className={`fd-kind${kind === k ? " on" : ""}`} aria-pressed={kind === k} onClick={() => (setKind(k), setStep("filter"), setPanel(""))}>
      {KIND_LABEL[k]}
    </button>
  ));
  const onCount = activeCount(f) + (f.icp && hasIcp ? 1 : 0);
  /** Something narrows the list (a filter, the ideal client, a search, past clients): only then is it counted (lib/countRules.ts scopedCount). */
  const findScoped = kind === "lookalikes" || onCount > 0 || !!q.trim();
  const clearAll = () => (setF(clearedFilters({ ...f, icp: false })), setQ(""));
  const noSeeds = kind === "lookalikes" && !like.length;
  // The quick picks under the bar: each turns one filter on, with how many of these companies have it (companies only).
  const stats = run ? insideStats(run.rows, f, p.first, sets.wayIn) : [];
  const focusBar = () => document.querySelector<HTMLElement>(".fd-search-bar textarea")?.focus();

  return (
    <div className="fd">
      <h1 className="lt-title lt-title-own">Find</h1>
      <div className="fd-bar">
        <div role="group" aria-label="What to find" className="fd-kinds">
          {kinds}
        </div>
        <div className="fd-tools">
          <button type="button" className={`fd-tbtn${step === "lookup" ? " on" : ""}`} aria-pressed={step === "lookup"} onClick={() => setStep(step === "lookup" ? "filter" : "lookup")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add a company by its website
          </button>
          <button type="button" className="fd-tbtn fd-askbtn" onClick={focusBar}>
            Ask Merlin
          </button>
          <button type="button" className="fd-tbtn" aria-expanded={panel === "saved"} onClick={() => setPanel(panel === "saved" ? "" : "saved")}>
            Saved searches · {lists.length}
          </button>
        </div>
      </div>

      {panel === "saved" && <SavedPanel onClose={() => setPanel("")} me={me} emailOn={!!p.emailOn} openList={(v) => (setPanel(""), p.openList(v))} onKeep={() => (setPanel(""), setStep("save"))} openAgent={() => p.openPage("integrations")} />}

      {p.first && p.stripOn && (
        <div role="note" className="fd-strip">
          <span>
            Searching is free.
            {me.proOpens ? ` Opening a company is free on your plan, up to ${me.proOpens.of} a day.` : ` Opening a company is ${COMPANY_PRICE} credits.`}
          </span>
          <button type="button" aria-label="Dismiss" className="fd-x" onClick={p.onStripOff}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}

      <section aria-label="Search" className="fd-top">
        <div className="fd-search-bar">
          <svg className="fd-search-ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <AskBar
            key={askText}
            variant="bar"
            rows={1}
            goLabel="Search"
            label="Describe the companies you want"
            initial={askText}
            placeholder={ui.layout === "phone" ? "SaaS hiring a sales leader" : "Describe the companies you want, like SaaS under 500 people hiring a sales leader"}
            vocab={vocab}
            onGo={applyPlan}
          />
        </div>
        <div role="group" aria-label="Quick picks" className="fd-sugs">
          {stats.map((t) => (
            <button key={t.key} type="button" aria-pressed={t.on} aria-busy={t.n === null} disabled={t.n === null && !t.on} data-stat={t.key} className={`fd-sug${t.on ? " on" : ""}`} onClick={() => setF(t.flip(f))}>
              <span>{t.short}</span>
              {kind === "companies" && <span className="fd-sug-n">{t.on ? found.toLocaleString("en-US") : <Count n={t.n} />}</span>}
            </button>
          ))}
          <button type="button" aria-pressed={kind === "lookalikes"} className={`fd-sug${kind === "lookalikes" ? " on" : ""}`} onClick={() => (setKind(kind === "lookalikes" ? "companies" : "lookalikes"), setStep("filter"))}>
            <span>Like my past clients</span>
          </button>
        </div>
        <div className="fd-row">
          {kind !== "lookalikes" && <IcpChip me={me} f={f} setF={setF} onProfile={p.onProfile} />}
          <OnChips f={f} setF={setF} groups={groups} />
          <button type="button" className={`m-btn m-btn-secondary fd-filtersbtn fd-browse${step === "browse" ? " on" : ""}`} aria-expanded={step === "browse"} onClick={() => setStep(step === "browse" ? "filter" : "browse")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            Filters
            {onCount > 0 && <span className="fd-filtersbtn-n">{onCount}</span>}
          </button>
          {onCount > 0 && (
            <button type="button" className="fd-link" onClick={clearAll}>
              Clear
            </button>
          )}
        </div>
        {kind === "lookalikes" && (
          <LikePanel
            tokens={like}
            all={likeAll}
            off={traitsOff}
            setOff={setTraitsOff}
            seeds={seedInfos}
            infos={infos}
            setSeeds={(ids) => setSeeds(ids)}
            isDefault={seeds === null}
            where={likeCountryWords(me.icp?.countries)}
            onAddSeat={() => ui.openAdd({ mode: "engagement", mine: true })}
          />
        )}
      </section>

      <section aria-label="Results" className="fd-prev">
        <div className="fd-prev-top">
          <span className="fd-prev-n" role="status" title={split ? icpSplitWords(split) : undefined}>
            {noSeeds ? "Pick a past client first." : p.waiting || !run ? "Counting the whole table…" : findScoped ? <><b>{Math.min(PREVIEW, found)}</b> of <b>{found.toLocaleString("en-US")}</b> {noun(found).replace(/^[\d,]+ /, "")}</> : "Everything on Merlin. Add a filter to narrow it."}
          </span>
          <input type="search" aria-label="Search these results" placeholder="Search by name or website" value={q} onChange={(e) => setQ(e.target.value)} className="fd-search" />
          <label className="fd-sort">
            <span className="fd-sort-l">Sort</span>
            <select value={pvSort.state ? "" : sort} onChange={(e) => e.target.value && (pvSort.set(null), setSort(e.target.value as SortKey))}>
              {pvSort.state && <option value="">By the column you clicked</option>}
              {sortsFor(KIND_TYPE[kind]).map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="m-btn m-btn-secondary fd-savebtn" disabled={p.waiting || !run || found === 0} onClick={() => setStep("save")}>
            Save as a list
          </button>
        </div>
        <Preview kind={kind} run={run} me={me} ranked={ranked} store={pvSort} openCompany={p.openCompany} openFractionals={() => p.openPage("fractionals")} onClear={activeCount(f) || q ? clearAll : null} />
        {/* A next step only for a list with something in it: never "Save the list, then open your first company" at 0. */}
        {!noSeeds && !(run && found === 0) && <p className="fd-kindnote">{NOTES[kind](p.first, planKind(me))}</p>}
      </section>

      {step !== "filter" && (
        <section ref={paneRef} role="dialog" aria-label={step === "save" ? "Save the list" : step === "browse" ? "All filters" : "Look up or add a company"} className="fd-pane fd-drawer">
          {step === "browse" && (
            <Browse
              groups={groups}
              quick={quick}
              f={f}
              setF={setF}
              me={me}
              infos={infos}
              first={p.first}
              hasIcp={hasIcp}
              lookalikes={kind === "lookalikes"}
              onProfile={p.onProfile}
              openNetwork={() => p.openPage("network")}
              onClose={() => setStep("filter")}
              onClear={clearAll}
              openRates={() => p.openPage("rates")}
              foot={
                <button type="button" className="m-btn m-btn-primary fd-primary fd-grow" disabled={p.waiting} onClick={() => setStep("filter")}>
                  {p.waiting ? "Counting…" : `Show ${noun(found)}`}
                </button>
              }
            />
          )}
          {step === "lookup" && <Lookup key={lookText} initial={lookText} me={me} onBack={() => setStep("filter")} openCompany={p.openCompany} />}
          {step === "save" && run && (
            <SavePane
              key={`${kind}:${found}`}
              kind={kind}
              f={fx}
              q={dq}
              sort={sort}
              rows={run.rows}
              n={found}
              scoped={findScoped}
              me={me}
              first={p.first}
              onBack={() => setStep("filter")}
              onSaved={(v) => p.openList(v)}
              onSlack={() => p.openPage("integrations")}
              act={async (a) => ui.act(a, { quiet: true })}
              unlock={ui.unlockMany}
              toast={toast}
            />
          )}
        </section>
      )}
    </div>
  );
}

function Chip({ v, f, setF, count }: { v: FilterValue; f: Filters; setF: (f: Filters) => void; count?: boolean }) {
  return (
    <button type="button" aria-pressed={v.on} disabled={!!v.off && !v.on} title={v.off} className={`fd-chip${v.on ? " on" : ""}`} onClick={() => setF(v.flip(f))}>
      <span>{v.label}</span>
      {count && v.n !== null ? <span className="fd-chip-n">{v.n.toLocaleString("en-US")}</span> : null}
      {v.off && !v.on ? <span className="fd-chip-n">{v.off === "Loading" ? "…" : "Not yet"}</span> : null}
    </button>
  );
}

const IconX = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

/** Every filter that is on (set in the drawer, a quick pick or the search bar): one removable chip each. */
function OnChips({ f, setF, groups }: { f: Filters; setF: (f: Filters) => void; groups: ReturnType<typeof filterGroups> }) {
  const seen = new Set<string>();
  const on = groups.flatMap((g) => g.filters.flatMap((d) => d.values.filter((v) => v.on && v.key !== "icp").map((v) => ({ v, label: d.name === v.label ? v.label : `${d.name}: ${v.label}` })))).filter((x) => !seen.has(x.v.key) && !!seen.add(x.v.key));
  return (
    <>
      {on.map(({ v, label }) => (
        <button key={v.key} type="button" className="fd-chip on fd-chip-x" aria-label={`Remove the filter ${label}`} onClick={() => setF(v.flip(f))}>
          <span>{label}</span>
          <IconX />
        </button>
      ))}
    </>
  );
}

/** The ideal client as one chip: on, the list keeps to it; off, it shows everyone. Edit goes to the profile. */
function IcpChip({ me, f, setF, onProfile }: { me: Me; f: Filters; setF: (f: Filters) => void; onProfile: () => void }) {
  if (icpEmpty(me.icp))
    return (
      <button type="button" className="m-btn m-btn-secondary fd-seticp" onClick={onProfile}>
        Set your ideal client
      </button>
    );
  return (
    <span className="fd-icpwrap">
      <button type="button" aria-pressed={f.icp} title={icpLabel(me.icp)} className={`fd-icpchip${f.icp ? " on" : ""}`} onClick={() => setF({ ...f, icp: !f.icp })}>
        <span className="fd-icpbox" aria-hidden>
          {f.icp && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
        Your ideal client
      </button>
      <button type="button" className="fd-link fd-edit" aria-label="Edit your ideal client" onClick={onProfile}>
        Edit
      </button>
    </span>
  );
}

/** The ideal client in the drawer: its parts as chips and how many companies fit, never a paragraph. */
function IcpParts({ me, infos, f, setF, onProfile }: { me: Me; infos: CoInfo[]; f: Filters; setF: (f: Filters) => void; onProfile: () => void }) {
  const line = useMemo(() => icpLine(infos, me), [infos, me]);
  const parts = icpLabel(me.icp)
    .split(" · ")
    .flatMap((x) => (x.startsWith("sells to ") ? [x] : x.split(", ")))
    .filter(Boolean);
  return (
    <div role="group" aria-label="Your ideal client" className="fd-dgroup">
      <div className="fd-dgroup-h">
        <span>Your ideal client</span>
        <button type="button" className="fd-link" onClick={onProfile}>
          Edit
        </button>
      </div>
      <div className="fd-chips">
        {parts.map((x) => (
          <span key={x} className="fd-tag">
            {x}
          </span>
        ))}
      </div>
      <div className="fd-icpfoot">
        <span className="fd-note">
          {word(line.match, "company fits", "companies fit")}
          {line.maybe ? `, ${line.maybe.toLocaleString("en-US")} more might` : ""}
        </span>
        <button type="button" aria-pressed={f.icp} className={`fd-icpchip${f.icp ? " on" : ""}`} onClick={() => setF({ ...f, icp: !f.icp })}>
          <span className="fd-icpbox" aria-hidden>
            {f.icp && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
          Show only these
        </button>
      </div>
    </div>
  );
}

/** The Filters drawer: the quick picks first, then every filter on the platform, grouped, each with its live count. */
function Browse(p: {
  groups: ReturnType<typeof filterGroups>;
  quick: { name: string; items: FilterValue[] }[];
  f: Filters;
  setF: (f: Filters) => void;
  me: Me;
  infos: CoInfo[];
  first: boolean;
  hasIcp: boolean;
  lookalikes: boolean;
  onProfile: () => void;
  openNetwork: () => void;
  onClose: () => void;
  onClear: () => void;
  openRates: () => void;
  foot: React.ReactNode;
}) {
  const { groups, f, setF } = p;
  const [open, setOpen] = useState<string>("");
  const total = groups.reduce((n, x) => n + x.filters.length, 0);
  return (
    <div className="fd-pane-in">
      <div className="fd-pane-top">
        <strong>Filters</strong>
        <button type="button" className="fd-link" onClick={p.onClear}>
          Clear
        </button>
        <button type="button" aria-label="Close the filters" className="fd-x" onClick={p.onClose}>
          <IconX />
        </button>
      </div>
      <div className="fd-dscroll">
        {p.hasIcp && !p.lookalikes && <IcpParts me={p.me} infos={p.infos} f={f} setF={setF} onProfile={p.onProfile} />}
        {p.quick.map((g) => (
          <div key={g.name} className="fd-dgroup">
            <span className="fd-dgroup-h">{g.name}</span>
            <div className="fd-chips">
              {g.items.map((v) => (
                <Chip key={v.key} v={v} f={f} setF={setF} />
              ))}
            </div>
          </div>
        ))}
        {p.first && !p.lookalikes && (
          <div className="fd-dgroup">
            <span className="fd-dgroup-h">You</span>
            <span className="fd-note">
              <button type="button" className="fd-inl" onClick={p.openNetwork}>Connect your network</button> to filter by &ldquo;I know someone there&rdquo;.
            </span>
          </div>
        )}
        <span className="fd-dall">All {total} filters</span>
        {groups.map((g) => (
          <div key={g.name} className="fd-dgroup">
            <span className="fd-dgroup-h">{g.name}</span>
            <div className="fd-acc">
              {g.filters.map((d) => {
                const picked = d.values.filter((v) => v.on);
                const id = `${g.name}/${d.name}`;
                const isOpen = open === id;
                return (
                  <div key={d.name} className="fd-acc-item">
                    <button type="button" aria-expanded={isOpen} className="fd-acc-h" onClick={() => setOpen(isOpen ? "" : id)}>
                      <span className="fd-acc-name">{d.name}</span>
                      <span className={`fd-acc-sum${picked.length ? " on" : ""}`}>{picked.length ? picked.map((v) => v.label).join(", ") : "Any"}</span>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d={isOpen ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
                      </svg>
                    </button>
                    {isOpen && (
                      <div className="fd-acc-body">
                        <div className="fd-chips">
                          {d.values.length ? (
                            d.values.map((v) => <Chip key={v.key} v={v} f={f} setF={setF} count />)
                          ) : activeCount(f) > 0 || f.icp ? (
                            // Nothing here matches the filters on now (the counts are of the rows they leave): say 0, and offer the way back.
                            <span className="fd-zero" data-facet-zero>
                              <span className="fd-note">0 match the filters on now.</span>
                              <button type="button" className="fd-outline" onClick={() => setF(activeCount(f) > 0 ? clearedFilters(f) : { ...f, icp: false })}>
                                {activeCount(f) > 0 ? "Clear filters" : "Show every company, not only your ideal client"}
                              </button>
                            </span>
                          ) : (
                            <span className="fd-note">Nothing on file for this yet.</span>
                          )}
                        </div>
                        {d.hint && <span className="fd-note">{d.hint}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <span className="fd-note">
          Filters show which seats have a rate or a name on file, never the rate or the name. See what fractionals charge in{" "}
          <button type="button" className="fd-inl" onClick={p.openRates}>
            Rate benchmarks
          </button>
          .
        </span>
      </div>
      <div className="fd-foot">{p.foot}</div>
    </div>
  );
}

/* ---------- one company in mind ---------- */

function Lookup({ initial, me, onBack, openCompany }: { initial: string; me: Me; onBack: () => void; openCompany: (id: string) => void }) {
  const ui = useUi();
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Found | null>(null);
  const go = async (t = text) => {
    if (t.trim().length < 3) return;
    setBusy(true);
    setRes(await findCompany(t));
    setBusy(false);
  };
  useEffect(() => {
    if (initial.trim().length >= 3) void go(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const free = !!me.proOpens && me.proOpens.left > 0;
  return (
    <div className="fd-pane-in">
      <div className="fd-pane-top">
        <strong>One company in mind?</strong>
        <button type="button" className="fd-link" onClick={onBack}>
          Close
        </button>
      </div>
      <span className="fd-note">
        Type its full name or its website. Merlin finds it even while it is locked. If Merlin does not have it yet, add it by its website and earn credits. Looking one up is {FIND_SAY}.
      </span>
      <form
        className="fd-look"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <label htmlFor="fd-lk">Company name or website</label>
        <input id="fd-lk" type="text" value={text} onChange={(e) => (setText(e.target.value), setRes(null))} placeholder="Full name or website, like cedarandpine.example" />
        <button type="submit" className="m-btn m-btn-primary fd-primary" disabled={busy || text.trim().length < 3} aria-busy={busy}>
          Look it up
        </button>
      </form>
      {res?.error && <p className="fd-err">{res.error}</p>}
      {res && res.recs.length > 0 &&
        res.recs.slice(0, 3).map((c) => (
          <div key={c.id} className="fd-found">
            <div className="fd-found-h">
              <span className="fd-tile" aria-hidden>
                {c.name.slice(0, 2).toUpperCase()}
                <TileLogo seed={c.id} />
              </span>
              <span>
                <strong>{c.name}</strong>
                <span>{c.cells.website?.s === "value" ? c.cells.website.v : ""}</span>
              </span>
            </div>
            <span>
              {[c.cells.industry?.s === "value" ? c.cells.industry.v : null, c.cells.revenue?.s === "value" ? `${c.cells.revenue.v} revenue` : null, c.friendly.fractional ? word(c.friendly.fractional, "fractional seat on file", "fractional seats on file") : null, c.friendly.open ? "hiring a fractional now" : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {c.hidden && <span className="fd-note">Named this once because you typed it in full. It stays locked in your lists until you open it.</span>}
            <button type="button" className="fd-outline" onClick={() => openCompany(c.id)}>
              {c.hidden ? (free ? "Open it, free on your plan today" : `Open it for ${COMPANY_PRICE} credits`) : "Open the company"}
            </button>
            <button type="button" className="fd-link" onClick={() => openWay(c.id)}>
              See your way in
            </button>
          </div>
        ))}
      {res?.none && (
        <div className="fd-found">
          <span>
            <strong>{res.q} isn&rsquo;t on Merlin yet.</strong> Add it by its website. Merlin reads the site and fills in what it can. You check it, and it is on file for every member.
          </span>
          <button type="button" className="fd-volt" onClick={() => ui.openAdd({ query: res.q, mode: "company" })}>
            Add {res.q.trim().length > 40 ? `${res.q.trim().slice(0, 40)}…` : res.q.trim()}
          </button>
          <span className="fd-note">Each fact Merlin does not have earns 1 credit, up to {me.earnCap} a day. A company is never added twice: the same website is the same company.</span>
        </div>
      )}
    </div>
  );
}

/* ---------- the save step ---------- */

function SavePane(p: {
  kind: FindKind;
  f: Filters;
  q: string;
  sort: SortKey;
  rows: Row[];
  n: number;
  /** The list is narrowed: "All that match" says its count. Unscoped it never does (lib/countRules.ts scopedCount). */
  scoped: boolean;
  me: Me;
  first: boolean;
  onBack: () => void;
  onSaved: (v: SavedViewRec) => void;
  onSlack: () => void;
  act: (a: Action) => Promise<{ ok: boolean; message: string; id?: string }>;
  unlock: Ui["unlockMany"];
  toast: ToastFn;
}) {
  const { me } = p;
  const type = KIND_TYPE[p.kind];
  const tab = p.kind === "roles" ? "hiring" : "all";
  const [name, setName] = useState(() => (p.kind === "lookalikes" ? "Like your past clients" : p.first && p.kind === "companies" && p.f.icp ? `${icpLabel(me.icp)}`.slice(0, 100) || "Your ideal client" : viewName(p.f, tab, type, null, me.function ?? null)));
  const [many, setMany] = useState<"all" | "25">(p.n > 25 ? "25" : "all");
  const [adds, setAdds] = useState<{ names: boolean; dm: boolean }>({ names: false, dm: false });
  const [alert, setAlert] = useState(true);
  const [busy, setBusy] = useState(false);
  const take = many === "all" ? p.n : Math.min(25, p.n);
  const companyKind = p.kind !== "fractionals";
  const cost = useMemo(() => saveCost(p.rows, take, me), [p.rows, take, me]);
  // What "Add data now" would open, and the server's quote for it (a dry run: nothing is spent).
  const items = useMemo(() => {
    const cos = runCompanies(p.rows, take);
    return [
      ...(adds.names ? cos.filter((i) => i.c.hidden).map((i) => ({ entity: "company" as const, id: i.c.id, field: "identity" })) : []),
      ...(adds.dm ? cos.flatMap(deciderRefs) : []),
    ];
  }, [p.rows, take, adds.names, adds.dm]);
  const itemsKey = items.map((x) => `${x.entity}:${x.id}:${x.field}`).join("|");
  const [quote, setQuote] = useState<UnlockQuote | { error: string } | null>(null);
  useEffect(() => {
    setQuote(null);
    if (!items.length) return;
    let live = true;
    const t = setTimeout(() => void fetchQuote(items).then((q) => live && setQuote(q)), 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey]);
  const quoted = quote && !("error" in quote) ? quote : null;
  const total = quoted?.cost ?? 0;
  const words = quoted ? quoteWords(quoted, ["fact", "facts"]) : null;
  const quoting = items.length > 0 && !quote;
  const credits = me.credits;
  const save = async () => {
    if (busy) return;
    setBusy(true);
    // One definition of the list: the place keeps the filters the preview ran (findModel.ts listPlace), so the table it opens holds the rows counted here.
    const { place, criteria } = listPlace(p.kind, p.f, p.q, p.sort, me.icp);
    const kind = p.kind === "lookalikes" ? "companies" : p.kind;
    const r = await p.act(listAct({ op: "save", name: name.trim(), place, criteria, email: alert, list: { kind, alert: { on: alert, email: alert, slack: alert } } }));
    if (!r.ok) {
      setBusy(false);
      p.toast(r.message || "That list didn't save. Try again.", true);
      return;
    }
    // Add data now: what the quote covers, in batches of 60, each quoted again first so the run never spends more than it said (workbench/run.ts).
    // The button that says the cost is the yes.
    if (quoted && quoted.fits > 0) {
      const out = await runUnlock({ items, quote: quoted, confirmed: true }, appDeps({ unlockMany: p.unlock }));
      if (out.stopped) p.toast(out.stopped, true);
    }
    setBusy(false);
    p.toast(r.message);
    p.onSaved({ id: r.id ?? `new:${Date.now()}`, name: name.trim() || viewName(p.f, tab, type), place, criteria, email: alert, createdAt: new Date().toISOString() });
  };
  return (
    <div className="fd-pane-in">
      <strong className="fd-save-h">Save these as a list</strong>
      <label className="fd-field">
        List name
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </label>
      <div role="radiogroup" aria-label="How many" className="fd-radios">
        <span className="fd-lab">How many?</span>
        {(
          [
            ["all", "All that match", p.scoped ? p.n : null],
            ["25", "Only the first", Math.min(25, p.n)],
          ] as const
        ).map(([k, label, v]) => (
          <button key={k} type="button" role="radio" aria-checked={many === k} className={`fd-radio${many === k ? " on" : ""}`} onClick={() => setMany(k)}>
            <span>{label}</span>
            {v != null && <b>{v.toLocaleString("en-US")}</b>}
          </button>
        ))}
      </div>
      {companyKind && (
        <div className="fd-adds">
          <span className="fd-lab">Add data now?</span>
          <Check
            on={adds.names}
            set={(v) => setAdds({ ...adds, names: v })}
            name="Company names and websites"
            sub={cost.locked ? `${word(cost.locked, "locked company", "locked companies")}${cost.free ? `, ${cost.free} free today on your plan` : ""}` : "Every company here is open to you"}
            cost={cost.free && !cost.names ? "Free" : `${COMPANY_PRICE} / row`}
            free={!cost.names}
          />
          <Check on={false} name="Who held each seat" sub="Opens with the company, free" cost="Free" free fixed />
          <Check on={adds.dm} set={(v) => setAdds({ ...adds, dm: v })} name="Decision makers" sub={cost.deciderN ? `Name and title of ${word(cost.deciderN, "decision maker", "decision makers")}, after the company` : "None locked at these companies"} cost="1 / row" free={!cost.deciderN} />
          <Check on={false} name="Your warm path" sub="Best path, from who you know and who held seats" cost="Free" free fixed />
        </div>
      )}
      <div className="fd-adds">
        <span className="fd-lab">Alert</span>
        <Check on={alert} set={setAlert} name="Tell me when this list changes" sub="A weekly email with new matches, and new roles in Slack once it is connected." cost="Free" free />
        {p.first && (
          <span className="fd-note">
            <strong>A saved list can carry an alert,</strong> so Merlin keeps watching after you leave.{" "}
            <button type="button" className="fd-inl" onClick={p.onSlack}>
              Add Slack
            </button>{" "}
            to get it there too.
          </span>
        )}
      </div>
      <div className="fd-total" role="status">
        <strong>{!items.length ? "This costs nothing." : quoting ? "Working out the cost…" : quote && "error" in quote ? quote.error : total === 0 ? "This costs nothing." : `This costs ${total.toLocaleString("en-US")} ${total === 1 ? "credit" : "credits"}.`}</strong>
        <span>
          {words && total > 0 ? `${words.after} ` : `You have ${credits.toLocaleString("en-US")} credits. `}
          {words?.stop ? `${words.stop} ` : ""}
          Anything you skip can be added later from the table, row by row or in bulk.
        </span>
      </div>
      <div className="fd-foot">
        <button type="button" className="fd-outline" onClick={p.onBack}>
          Back
        </button>
        <button type="button" className="m-btn m-btn-primary btn-wrap fd-primary fd-grow" onClick={() => void save()} disabled={busy || quoting} aria-busy={busy}>
          {total > 0 ? `Save and spend ${total.toLocaleString("en-US")} ${total === 1 ? "credit" : "credits"}` : "Save and open the table"}
        </button>
      </div>
    </div>
  );
}

function Check({ on, set, name, sub, cost, free, fixed }: { on: boolean; set?: (v: boolean) => void; name: string; sub: string; cost: string; free?: boolean; fixed?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={fixed ? true : on} aria-disabled={fixed} className="fd-check" onClick={() => !fixed && set?.(!on)}>
      <span className={`fd-box${on || fixed ? " on" : ""}`} aria-hidden>
        {(on || fixed) && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <span className="fd-check-t">
        <span>{name}</span>
        <span>{sub}</span>
      </span>
      <span className={`fd-cost${free ? " free" : ""}`}>{cost}</span>
    </button>
  );
}

/* ---------- saved searches ---------- */

function SavedPanel({ me, emailOn, openList, onKeep, openAgent, onClose }: { me: Me; emailOn: boolean; openList: (v: SavedViewRec) => void; onKeep: () => void; openAgent: () => void; onClose: () => void }) {
  const ui = useUi();
  // On the one overlay system: focus goes in, Escape closes it, focus goes back to "Saved searches".
  const ref = useRef<HTMLElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "free" });
  const toast = useToast();
  const lists = listsOf(me);
  const [ren, setRen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const cap = me.plan?.limits.savedViews;
  return (
    <section ref={ref} aria-label="Saved searches" className="fd-saved">
      <div className="fd-saved-list">
        {lists.map((v) => (
          <div key={v.id} className="fd-saved-card">
            {ren === v.id ? (
              <>
                <label className="fd-field">
                  New name
                  <input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={100} />
                </label>
                <div className="fd-saved-acts">
                  <button type="button" className="m-btn m-btn-primary m-btn-sm fd-primary fd-sm" onClick={async () => (await ui.act({ type: "savedView", op: "rename", id: v.id, name: draft }), setRen(null))}>
                    Save name
                  </button>
                  <button type="button" className="fd-outline fd-sm" onClick={() => setRen(null)}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <strong>{v.name}</strong>
                <span className="fd-note">
                  {kindOfList(v) === "companies" ? "Companies" : kindOfList(v) === "roles" ? "Open roles" : kindOfList(v) === "seats" ? "Seats" : "People"} · alert {alertWords(v.alert, { email: emailOn }).toLowerCase()}
                  {v.place ? "" : " · saved by a tool you connected"}
                </span>
                <div className="fd-saved-acts">
                  <button type="button" className="fd-outline fd-sm" onClick={() => openList(v)}>
                    Open
                  </button>
                  <button type="button" role="switch" aria-checked={v.alert.on} className={`fd-mail${v.alert.on ? " on" : ""}`} onClick={() => void ui.act(listAct({ op: "alert", id: v.id, list: { alert: { on: !v.alert.on } } }))}>
                    {v.alert.on ? "Alert on" : "Alert off"}
                  </button>
                  <button type="button" className="fd-link" onClick={() => (setRen(v.id), setDraft(v.name))}>
                    Rename
                  </button>
                  <button
                    type="button"
                    className="fd-link"
                    onClick={async () => {
                      const at = lists.findIndex((x) => x.id === v.id);
                      const r = await ui.act({ type: "savedView", op: "delete", id: v.id }, { quiet: true });
                      if (r.ok) toast(`Removed "${v.name}".`, false, { action: { label: "Undo", onClick: () => void ui.act({ type: "savedView", op: "restore", view: v, at }) }, ms: 8000 });
                    }}
                  >
                    Remove
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
        {!lists.length && (
          <div className="fd-saved-card fd-saved-none">
            <strong>No saved searches yet.</strong> A saved search keeps your filters so you can open them in one tap, and Merlin {emailOn ? "can email you new matches each week" : "tells you about new matches in the bell"}.
          </div>
        )}
      </div>
      <div className="fd-saved-foot">
        <button type="button" className="fd-outline fd-sm" onClick={onKeep}>
          Save the filters on screen
        </button>
        <span className="fd-note">
          {cap != null ? `Free keeps ${cap} saved search. Pro and the trial keep as many as you like.` : "Keep as many as you like."}{" "}
          <button type="button" className="fd-inl" onClick={openAgent}>
            A tool you connect
          </button>{" "}
          to Merlin can open them too.
        </span>
      </div>
    </section>
  );
}

/* ---------- the preview ---------- */

const TINTS = ["#E3E8F7", "#E8F3EE", "#FFE7A8", "#F3E8F5", "#DDF0F7", "#FBE3D6"];
const ini = (s: string) =>
  s
    .split(/\s+/)
    .filter((w) => w && !["and", "of", "Fractional", "the"].includes(w))
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const PREVIEW_KEYS = ["name", "c2", "c3", "sig"] as const;
/** A price or a lock in a cell ("1 credit", "Opens with the company") is not a value: it sorts last. */
const LOCK_WORDS = /credit|opens|locked|hidden|not on file|no posting|no rate/i;
function previewSortCols(kind: FindKind, head: readonly string[]): SortCol<PreviewRow>[] {
  const txt = (v: string | null | undefined) => (v && !LOCK_WORDS.test(v) ? v : null);
  const money = kind === "seats" || kind === "roles";
  return [
    { key: "name", label: head[0], get: (r) => (r.open ? r.name : null) },
    { key: "c2", label: head[1], kind: kind === "fractionals" ? "number" : "text", get: (r) => txt(r.c2) },
    { key: "c3", label: head[2], get: (r) => (r.c3muted ? null : txt(r.c3)) },
    { key: "sig", label: head[3], kind: money ? "money" : "text", get: (r) => txt(r.sig) },
  ];
}

function Preview({ kind, run, me, ranked, store, openCompany, openFractionals, onClear }: { kind: FindKind; run: ReturnType<typeof findRun> | null; me: Me; ranked: Map<string, LikeRow> | null; store: SortStore; openCompany: (id: string) => void; openFractionals: () => void; /** Clear every filter and the search: the empty preview's one button (null: nothing to clear). */ onClear: (() => void) | null }) {
  const head = HEADS[kind];
  const raw = useMemo(() => (!run ? [] : kind === "fractionals" ? (run.fractionals ?? []).slice(0, PREVIEW).map(fractionalRow) : run.rows.slice(0, PREVIEW).map((r) => previewRow(kind, r, me, ranked?.get(r.key) ?? null))), [run, kind, me, ranked]);
  // Click a header to sort the preview by it, both ways; a locked name or a price word sorts last.
  const sortCols = useMemo(() => previewSortCols(kind, head), [kind, head]);
  const sorter = useMemo(() => sorterOf(raw, sortCols, store), [raw, sortCols, store]);
  const rows = sorter.rows;
  return (
    <div className="fd-grid-wrap">
      <div className="fd-grid" role="table" aria-label="Preview">
        <div role="row" className="fd-grow-h">
          <span role="columnheader">#</span>
          {head.map((h, k) => (
            <SortHeader key={h} as="div" s={sorter} k={PREVIEW_KEYS[k]}>
              {h}
            </SortHeader>
          ))}
        </div>
        {!run && kind !== "lookalikes" &&
          Array.from({ length: 5 }, (_, k) => (
            <div key={k} role="row" className="fd-grow-r" aria-hidden>
              <span className="td-skel" style={{ width: 14 }} />
              <span className="td-skel" style={{ width: "70%" }} />
              <span className="td-skel" style={{ width: "50%" }} />
              <span className="td-skel" style={{ width: "50%" }} />
              <span className="td-skel" style={{ width: "40%" }} />
            </div>
          ))}
        {run && kind === "fractionals" && !run.fractionals && <Loading line="Loading the directory" shape="table" rows={5} />}
        {run && !rows.length && (kind !== "fractionals" || run.fractionals) && (
          <div className="fd-note fd-pad fd-empty">
            <p>Nothing matches all of these. Take a filter off to see more.</p>
            {onClear && (
              <button type="button" className="fd-outline" onClick={onClear}>
                Clear filters
              </button>
            )}
          </div>
        )}
        {rows.map((r, k) => (
          <div key={r.key} role="row" className="fd-grow-r">
            <span role="cell" className="fd-num">
              {k + 1}
            </span>
            <span role="cell" className="fd-namecell">
              <span className="fd-tile" style={{ background: r.open ? TINTS[k % 6] : "#EEF1EF" }} aria-hidden>
                {r.open ? ini(r.name) : <IconLock size={13} />}
                {kind !== "people" && kind !== "fractionals" && <TileLogo seed={r.companyId} locked={!r.open} />}
              </span>
              <span className="fd-namebox">
                {r.companyId ? (
                  <button type="button" className={`fd-name${r.open ? "" : " locked"}`} onClick={() => openCompany(r.companyId!)}>
                    {r.name}
                  </button>
                ) : (
                  <button type="button" className={`fd-name${r.open ? "" : " locked"}`} onClick={openFractionals}>
                    {r.name}
                  </button>
                )}
                <span className="fd-sub">
                  <span>{r.sub}</span>
                  {r.pill && <span className={`fd-pill${/credit/.test(r.pill) ? " lock" : r.pill === "Free" ? " mint" : ""}`}>{r.pill}</span>}
                </span>
              </span>
            </span>
            <span role="cell">{r.c2}</span>
            <span role="cell" className={r.c3muted ? "fd-muted" : ""}>
              {r.c3}
            </span>
            <span role="cell">{r.sig && <span className={`fd-pill${r.sig === "Hiring now" || r.sig === "Member" ? " mint" : /credit/.test(r.sig) ? " lock" : ""}`}>{r.sig}</span>}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- lookalikes: the seeds and the profile built from them ---------- */

function LikePanel({
  tokens,
  all,
  off,
  setOff,
  seeds,
  infos,
  setSeeds,
  isDefault,
  onAddSeat,
  where,
}: {
  tokens: string[];
  all: string[];
  off: LikeTrait[];
  setOff: (x: LikeTrait[]) => void;
  seeds: CoInfo[];
  infos: CoInfo[];
  setSeeds: (ids: string[]) => void;
  isDefault: boolean;
  onAddSeat: () => void;
  /** "in the US": the country choice the matches keep to, or "". */
  where: string;
}) {
  const [text, setText] = useState("");
  const [picking, setPicking] = useState(false);
  const skip = new Set(seeds.map((s) => s.c.id));
  const hits = seedMatches(infos, text, skip);
  const ids = seeds.map((s) => s.c.id);
  const chips = traitChips(tokens);
  const offChips = traitChips(all).filter((c) => off.includes(c.k));
  const picker = (
    <div className="fd-seedpick">
      <label htmlFor="fd-seed" className="fd-lab">
        Add a company you can see
      </label>
      <input id="fd-seed" type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="A client's name, like Cedar and Pine" />
      {hits.length > 0 && (
        <ul className="fd-seedhits">
          {hits.map((i) => (
            <li key={i.c.id}>
              <button type="button" className="fd-link" onClick={() => (setSeeds([...ids, i.c.id]), setText(""))}>
                Add {i.c.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {text.trim().length >= 2 && !hits.length && <span className="fd-note">No company you have open by that name. Open it first, or look it up by its full name.</span>}
    </div>
  );
  if (!seeds.length)
    return (
      <div className="fd-like">
        <strong>Lookalikes start from your past clients.</strong>
        <span className="fd-note">You have no seats on Merlin yet, so there is nothing to match against. Add a seat you held, or pick companies you have won, and Merlin lists the companies most like them. Each fact you add to a seat earns 1 credit.</span>
        <div className="fd-like-acts">
          <button type="button" className="fd-volt fd-sm" onClick={onAddSeat}>
            Add a seat you held
          </button>
          <button type="button" className="fd-outline fd-sm" aria-expanded={picking} onClick={() => setPicking(!picking)}>
            Pick companies you&apos;ve won
          </button>
        </div>
        {picking && picker}
      </div>
    );
  return (
    <div className="fd-like">
      <span className="fd-like-words">
        <strong>{profileWords(tokens).replace(/:.*$/, "")}.</strong> Each match shares at least 3 of these. Take one off to widen it.{where ? ` Kept to companies ${where}, and those with no country on file.` : ""}
      </span>
      <div className="fd-chips" aria-label="The profile">
        {chips.map((c) => (
          <button key={c.k} type="button" className="fd-chip on fd-chip-x" aria-label={`Take off: ${c.label}`} onClick={() => setOff([...off, c.k])}>
            <span>{c.label}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ))}
        {offChips.map((c) => (
          <button key={c.k} type="button" className="fd-chip" onClick={() => setOff(off.filter((k) => k !== c.k))}>
            Put back: {c.label}
          </button>
        ))}
      </div>
      <span className="fd-lab">{isDefault ? "From your seats" : "Your past clients"}</span>
      <div className="fd-chips">
        {seeds.map((s) => (
          <button key={s.c.id} type="button" className="fd-chip fd-chip-x" aria-label={`Leave out ${s.c.hidden ? "this company" : s.c.name}`} onClick={() => setSeeds(ids.filter((x) => x !== s.c.id))}>
            <span>{s.c.hidden ? "A company you held a seat at" : s.c.name}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ))}
      </div>
      {picker}
    </div>
  );
}
