"use client";

import { decidesFor, sizeOnFile } from "@/lib/decidesTitle";
import { roleLabel, workBeside } from "@/lib/roleWork";
import { PageShell } from "./frames";

/**
 * Companies in the new design (find-design/v5, ref-target-companies-v2): three questions
 * (who's hiring for my expertise, who fits my ideal client, find clients like my past clients),
 * Opportunities, All Companies and Saved with their counts, quick filters with counts, and one row a
 * company: name and "Industry · City", the fit ring (criteria of the ideal client matched, of the ones on file), the hiring
 * signal (an open role, its age, the rate only when posted; else Crystal Ball's signal or the past
 * hires), the warm introduction (who the best way in goes through), the functions it hired
 * fractionals for, Add to pipeline, and "..." with Save, Watch, Find my warmest introduction, Hide.
 *
 * The full Companies table (every column, filter, sort and saved view) is today's workbench, one
 * click away ("Full table"). The top bar's search narrows these lists too. Ask Merlin's bar sits on top
 * (CompaniesAsk.tsx, Find's plain-words search since Find was retired on 2026-12-15): what it sets opens
 * the full table with those filters on. Lookalikes moved to Crystal Ball the same day.
 */
import { Count, ListFailed } from "../loadState";
import { BUSY_WORDS } from "../states";
import { failedBusy } from "../../ui/netGuard";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { goBack, openHere, useMore, usePlace } from "../../ui/place";
import { askedMode, onTargetsMode, setTargetsMode, takeFits, type TargetsMode } from "./targetsMode";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { openLookalikes, useApp } from "../shell/pages";
import { CompaniesAsk } from "../CompaniesAsk";
import { IcpSuggestCard } from "../IcpSuggest";
import { useUi } from "../ui";
import { freeCompanyNow, proOpensUsed } from "../display";
import { CAPPED_SHORT, OPEN_EMPTY, cappedCount } from "@/lib/priceWords";
import { useToast } from "../../ui/shared";
import { ui3Action } from "@/lib/ui3";
import { useUi3Head } from "./head";
import { isWarm, pipeAddedToast, setWarmFocus, useCoActs, type TRow } from "./data";
import { type MarketPick } from "@/lib/marketFunnel";
import { MarketList } from "./MarketList";
import { donePendingPick, marketPickToUrl, peekMarketPick } from "./marketPick";
import { useTargetsPages } from "./targetsPages";
import { usePipeline, useTargetIds } from "../pipelineStore";
import { Art } from "./illustrations";
import { Ic, type IconName } from "./icons";
import { Av, Band, Chip, CoLogo, FitRing, RowMenu, Wait, ownClick } from "./parts";
import { OppStrip } from "./Opp";
import { oppOfRow } from "./oppView";
import { setCompanyIntent } from "./companyIntent";
import { Bone } from "../bones";
import { markOpened, useFlashRow } from "../keepOpened";
import { icpEmpty, noPostingHere } from "../model";
import { FIT_TIP, coLine, coName, coTitle, isGoodFit, keepPlace, plural, predicted } from "./model";
import { oppTitle } from "./Home";
import { sigShown } from "../crystal/crystalModel";
import { leaderOfRec } from "@/lib/read/leaderStatus";
import { raisedWithin } from "@/lib/funding/types";
import { GiveChips, PersonBtn, useClayBack, type PersonRef } from "./PersonCard";
import { PassButton } from "../PeerSheets";
import { CO_ACT_WORDS } from "./coActs";
import { YOUR_CLIENT, askedOf, clientOf, dealWord, pastTarget, useDeal } from "./dealState";
import { NextStepSheet, stepWords } from "./NextStep";
import { reasonFor } from "./reasonFor";
import { useRecord } from "./recordStore";
import { memberToday, nextOf } from "../pipeline/model";
import { rowGives } from "./personModel";
import "./auditPages.css";
import { LockedPairCell, OPEN_FOR, lockedPairOn } from "../LockedPair";
import { FactTap } from "./FactTap";
import { factTappable } from "../company/sections/Facts";
import { shown } from "../model";

const Workbench = onDemand((loading) => dynamic(() => import("../shell/workbenchPage").then((m) => m.WorkbenchPage), { ssr: false, loading }), { wait: () => <Wait line="Loading the full table" shape="table" pills what="The full table" /> });

import { countedFn, hiringLine } from "@/lib/countRules";
import { QF_WORDS, hasWayIn, idealTileWords, targetsScoped, targetsWords, type QF, type TabK, type Tile } from "./targetsModel";
import { SendRetry } from "../send/SendRetry";
import { CompaniesPage } from "./companies/Page";
// The labels and icons; the server counts and applies the same tests (targetsModel.ts QF_TESTS, checked to agree).
const QFS: { k: QF; l: string; ic: IconName; f: (r: TRow) => boolean }[] = [
  // The same fit as the page's headline count ("54 companies match most of your ideal client"): one definition
  // (fresh-eyes trial-decider-email-2), in the same words, counted in the list on screen (the tile counts every company).
  { k: "fit", l: "Matches most of your ideal client", ic: "diamond", f: (r) => isGoodFit(r.fit) },
  { k: "hiring", l: "Hiring now", ic: "brief", f: (r) => r.hire },
  // A way in waiting at a locked company counts too (TRow.lockedWay): who it is shows once the company is open.
  { k: "warm", l: "Ways in", ic: "route", f: (r) => hasWayIn(r) },
  { k: "new", l: "New this week", ic: "calnew", f: (r) => r.hire && !!r.role?.fresh },
  // Raises from SEC filings (CompanyRec.funding): a public-source fact, free.
  { k: "raised12", l: "Raised in 12 months", ic: "coin", f: (r) => raisedWithin(r.i.c.funding, 12, Date.now()) },
  { k: "raised36", l: "Raised in 3 years", ic: "coin", f: (r) => raisedWithin(r.i.c.funding, 36, Date.now()) },
];
/** Rows a page of the list carries (the server sends them 50 at a time: lib/targetsPage.ts). */
export const PAGE = 50;
const cellV = (c: import("@/lib/tableTypes").Cell | undefined) => (c?.s === "value" ? c.v : "");

/** The rows opened from the list on screen, kept for this visit (Companies keeps them in place). */
let pinStore: { key: string; m: Map<string, number> } = { key: "", m: new Map() };

export function Ui3Targets() {
  const c = useApp();
  // A reload and Back find the face they left. The shell opens a saved list in the table (targetsMode.ts): the list itself, not the overview.
  const [face, setView] = usePlace<TargetsMode>("companies.face", "list");
  const asked = useSyncExternalStore(onTargetsMode, askedMode, () => null);
  // Full table opened from Companies is an entry of its own, so Back, the page's and the browser's, is Companies as they left it.
  const [over, setOver] = usePlace<boolean>("companies.over", false);
  const view = asked ?? face;
  const toList = () => (setOver(false), setView("list"));
  const toTable = () => (openHere(), setOver(true), setView("table"));
  useLayoutEffect(() => {
    if (!asked) return;
    setView(asked);
    setTargetsMode(null);
  }, [asked, setView]);
  // Your market's "Show all N" (marketPick.ts): Companies on exactly that set, kept in the address.
  const [pick, setPick] = useState<MarketPick | null>(peekMarketPick);
  useEffect(() => {
    donePendingPick();
    marketPickToUrl(pick);
  }, [pick]);
  if (view === "table")
    return (
      <>
        <TableHead onBack={() => (over ? goBack(toList) : toList())} />
        <Workbench />
      </>
    );
  if (pick) return <MarketList c={c} pick={pick} onClear={() => setPick(null)} />;
  if (c.me.coTabs) return <CompaniesPage onTable={toTable} />;
  // Lookalikes is Crystal Ball's (owner, 2026-12-15): "Find clients like my past clients" opens it there.
  return <List onTable={toTable} onLike={() => openLookalikes(c)} c={c} />;
}

function TableHead({ onBack }: { onBack: () => void }) {
  useUi3Head([{ label: "Explore" }, { label: "Companies", go: onBack, href: "#" }], "Full table");
  return (
    <div className="u3 u3-backbar">
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onBack}>
        <Ic n="back" />
        Back to Companies
      </button>
    </div>
  );
}

function List({ c, onTable, onLike }: { c: ReturnType<typeof useApp>; onTable: () => void; onLike: () => void }) {
  useUi3Head([{ label: "Explore" }], "Companies");
  useClayBack();
  // The list from the server, 50 rows at a time (targetsPages.ts): sorted, filtered, searched and counted there.
  const inPipe = useTargetIds(true);
  const pipe = usePipeline(false).view;
  const acts = useCoActs();
  const toast = useToast();
  const ui = useUi();
  // "My ideal client" opens the profile at its ideal client, not at the title and function above it.
  const openIcp = () => {
    c.openProfile();
    let n = 0;
    const go = () => {
      const el = document.getElementById("hunt-icp");
      if (el) el.scrollIntoView({ block: "start" });
      else if (n++ < 20) requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  };
  // Watching is the table's "following" view: ?v=following (the bell, an email, the old Following link) opens it here.
  const [tab, setTabRaw] = usePlace<TabK>("co.tab", () => (c.table.tab === "following" ? "watching" : "opps"), { home: "opps" });
  const setTab = (k: TabK) => {
    setTabRaw(k);
    // The address says which list is on screen, so a reload or a shared link opens the same one.
    if (k === "watching" && c.table.tab !== "following") c.table.setTab("following");
    else if (k !== "watching" && c.table.tab === "following") c.table.setTab("all");
  };
  useEffect(() => {
    if (c.table.tab === "following" && tab !== "watching") setTabRaw("watching");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.table.tab]);
  const [tile, setTile] = usePlace<Tile>("co.tile", "all");
  const [qf, setQf] = usePlace<QF | null>("co.quick", null);
  // From "Find a client" the list comes first, until another list is picked.
  const [first, setFirst] = usePlace<boolean>("co.first", false);
  const q = c.table.query.trim().toLowerCase();
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const hasIcp = !icpEmpty(c.me.icp);
  useEffect(() => {
    if (!takeFits()) return;
    setTile(hasIcp ? "ideal" : "all");
    setTab("all");
    setFirst(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Crystal Ball's rows, for a company's signal when it isn't hiring.
  const radar = useMemo(() => {
    const m = new Map<string, import("@/lib/radar/types").RadarRow>();
    for (const r of c.legacy.homeProps.data?.rows ?? []) m.set(r.id, r);
    for (const r of c.shell.radar.data?.rows ?? []) m.set(r.id, r);
    return m;
  }, [c.legacy.homeProps.data, c.shell.radar.data]);

  // Every list and count is worked out on the server, on every company (targetsModel.ts targetsList and targetsCounts):
  // the tile's "hiring" keeps TRow.hire, "ideal" a good fit that isn't the member's own, the search reads what they see.
  const ask = useMemo(() => ({ tab, tile, q, qf }), [tab, tile, q, qf]);
  const listKey = JSON.stringify([tab, tile, q, qf]);
  const [drew, setDrew] = useMore("co.rows", listKey, PAGE);
  const pg = useTargetsPages(ask, { first: drew, me: c.me, byId: c.byId, changed: c.view?.version, pipe, inPipe });
  // Loading: nothing to draw yet, or another list was asked for and its answer is not here (pg.pending). Either way no
  // count, heading or empty state is shown for a list whose answer is not known (FUNC-9).
  const t = { loading: pg.loading || pg.pending };
  const counts = pg.counts;
  // Companies hiring, the one count (lib/countRules.ts hiringOf, on the server): Home, this card, My Network and the connector say the same.
  const hiringN = { companies: counts?.hiring ?? 0 };
  // The member's own companies (seats, clients, wins) are never an ideal-client pick.
  const ideal = { length: counts?.ideal ?? 0 };
  // A company opened from this list keeps its row (and is marked) until the list itself changes, back from its page too.
  const [pinned, setPinnedRaw] = useState<Map<string, number>>(() => (pinStore.key === listKey ? pinStore.m : new Map()));
  const setPinned = (f: (m: Map<string, number>) => Map<string, number>) =>
    setPinnedRaw((m) => {
      const next = f(m);
      pinStore = { key: listKey, m: next };
      return next;
    });
  useEffect(() => {
    if (pinStore.key !== listKey) {
      pinStore = { key: listKey, m: new Map() };
      setPinnedRaw(pinStore.m);
    }
  }, [listKey]);
  const rows = keepPlace(pg.rows, (r) => r.i.c.id, pinned);
  // The whole list's count, from the server: the rows on screen are its first pages.
  // Null for All Companies with nothing on: every company on Merlin is never counted (targetsModel memberCounts).
  const n = pg.ready ? pg.total : rows.length;
  const scoped = targetsScoped(ask);
  // The end of the list scrolled into view asks for the next 50, as Show more does.
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => void (!t.loading && pg.rows.length > drew && setDrew(pg.rows.length)), [t.loading, pg.rows.length, drew, setDrew]);
  const moreRef = useRef(pg.more);
  moreRef.current = pg.more;
  const hasMore = pg.next != null;
  useEffect(() => {
    const el = endRef.current;
    if (!el || !hasMore || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && moreRef.current(), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, rows.length]);
  // Back from a company opened here, or one just opened in its row: the row scrolls into view and is highlighted for a moment (keepOpened.ts).
  const { flashId, flash } = useFlashRow("targets", rows.length > 0);

  // The heading and the empty state, from the ask and the server's counts (targetsModel.ts targetsWords): a tab's own
  // count never moves with a chip, and an empty list a filter caused says so and offers to clear it (QA audit FUNC-6).
  const own = tab === "all" ? null : counts?.tabs[tab] ?? 0;
  const words = targetsWords(ask, { n, own, hasIcp });
  // While the list loads, the heading is a bone in its place (the words stay for a screen reader), so the page keeps the
  // shape it is about to have instead of a line of words that says nothing (owner, 2026-12-11).
  const head = pg.failed ? (
    "This list didn't load."
  ) : !pg.ready ? (
    <span className="bn tg-hbone" aria-busy>
      <Bone w={240} h={28} />
      <span className="sr-only">Loading this list.</span>
    </span>
  ) : (
    words.head
  );
  const clearAll = () => (setTile("all"), setQf(null), c.table.setQuery(""));
  const empty = words.empty && {
    ...words.empty,
    go: words.empty.kind === "icp" ? openIcp : words.empty.kind === "filter" ? clearAll : tab === "all" ? () => ui.openAdd() : () => setTab("all"),
  };
  // Your pipeline: every open deal, Target to Proposal, the same count as Pipeline's board (owner retest, Dec 21, 2026: "Your targets" said 14 while
  // Pipeline's Target column said 9; "target" is that column's word alone). It also holds the companies saved before Saved
  // was folded into it: the tab then says both.
  const pipeLabel = (counts?.savedOnly ?? 0) > 0 ? "Your pipeline and saved" : "Your pipeline";

  const addPipe = async (r: TRow) => {
    const res = await acts.addPipe(r.i.c.id);
    pipeAddedToast(toast, res, { id: r.i.c.id, openCompany: c.openCompany });
  };
  const listFirst = first && tab === "all" && tile === (hasIcp ? "ideal" : "all");
  const hide = async (r: TRow) => {
    const res = await c.act(ui3Action({ ui3Hide: { id: r.i.c.id, on: true } }), { quiet: true });
    if (!res.ok) return;
    toast("Hidden from these lists.", false, { action: { label: "Undo", onClick: () => void c.act(ui3Action({ ui3Hide: { id: r.i.c.id, on: false } }), { quiet: true }) } });
  };

  // One set of columns for the header and every row (auditPages.css lays the table out as a subgrid at 1,301px and up).
  const cols = "minmax(190px,1.4fr) 64px minmax(190px,1.5fr) minmax(140px,1fr) minmax(100px,.7fr) auto";

  return (
    <PageShell template="list" className="u3-tg">
      <div className="u3-wrap">
        <Band title="Companies" lede="The companies to win as your next client." />
        {!listFirst && (
          <>
            <CompaniesAsk />
            <IcpSuggestCard />

            <h2 className="sr-only">Start from a question</h2>
            <div className="m-qcards">
              <button type="button" className="m-qcard am" aria-pressed={tile === "hiring"} onClick={() => (setTile(tile === "hiring" ? "all" : "hiring"), setTab("all"))}>
                <Ic n="brief" className="m-qi" />
                <h3 className="m-h3">Who&apos;s hiring for my expertise?</h3>
                <p>{hiringN.companies && !t.loading ? `${hiringLine({ companies: hiringN.companies, fn: countedFn(fn), icp: hasIcp })}.` : hasIcp ? "Companies that fit your ideal client with an open role in your function." : "Companies with an open role in your function."}</p>
                <Art name="doorway" className="m-qart" />
                <span className="m-iconbtn m-go" aria-hidden="true">
                  <Ic n="arrow" />
                </span>
              </button>
              {/* With no ideal client yet nothing can match: the card opens it to set instead of an empty list. */}
              <button type="button" className="m-qcard co" aria-pressed={hasIcp ? tile === "ideal" : undefined} onClick={() => (hasIcp ? (setTile(tile === "ideal" ? "all" : "ideal"), setTab("all")) : openIcp())}>
                <Ic n="star" className="m-qi" />
                <h3 className="m-h3">Who fits my ideal client?</h3>
                <p>{!hasIcp ? "Say who you want as clients, and Merlin lists the companies that match." : ideal.length && !t.loading ? idealTileWords(ideal.length, counts?.fit ?? null) : "Companies that match most of your ideal client, from the facts on file."}</p>
                <Art name="summit" className="m-qart" />
                <span className="m-iconbtn m-go" aria-hidden="true">
                  <Ic n="arrow" />
                </span>
              </button>
              <button type="button" className="m-qcard gold" onClick={onLike}>
                <Ic n="layers" className="m-qi" />
                <h3 className="m-h3">Find clients like my past clients.</h3>
                <p>Lookalikes of the companies you held seats at.</p>
                <Art name="arches" className="m-qart" />
                <span className="m-iconbtn m-go" aria-hidden="true">
                  <Ic n="arrow" />
                </span>
              </button>
            </div>
          </>
        )}

        <div className="tg-bar">
          <div className="m-tabs" role="tablist" aria-label="Lists">
            {(
              [
                ["opps", "Opportunities", counts?.tabs.opps ?? 0],
                ["all", "All Companies", null],
                ["saved", pipeLabel, counts?.tabs.saved ?? 0],
                ["watching", "Watching", counts?.tabs.watching ?? 0],
              ] as const
            ).map(([k, l, cnt]) => (
              <button key={k} type="button" className="m-tab" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-tab={k} data-count={counts && cnt != null ? cnt : undefined}>
                {/* Until every company is here a count would read low: a skeleton, never a number (trust audit, 2026-12-04). */}
                {/* A tab's count is of every company it holds: it never moves with the tab picked, a chip or a search. */}
                {/* All Companies has none: a member never learns how many companies Merlin holds (owner decision 2026-12-13). */}
                {l}
                {k !== "all" && (
                  <>
                    {" "}
                    <Count n={counts ? cnt : null} className="m-tc" />
                  </>
                )}
              </button>
            ))}
          </div>
          <div className="m-toolbar m-ph-hide">
            {tile !== "all" && (
              <button type="button" className="m-chip am" onClick={() => setTile("all")}>
                {tile === "hiring" ? "Hiring for my expertise" : "Matches most of my ideal client"} <Ic n="x" />
              </button>
            )}
            {q && (
              <button type="button" className="m-chip cobalt" onClick={() => c.table.setQuery("")}>
                &ldquo;{c.table.query}&rdquo; <Ic n="x" />
              </button>
            )}
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={openIcp}>
              <Ic n="target" />
              My ideal client
            </button>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onTable} title="Every column, filter, sort and saved view">
              <Ic n="sliders" />
              Full table
            </button>
          </div>
        </div>

        <div className="m-fchips tg-qf" role="group" aria-label="Quick filters">
          {QFS.map((x) => {
            // A chip counts the companies of the tab on screen that pass it: its own answer, never the last list's.
            // Null: a chip that would say close to Merlin's size shows no count (targetsModel memberCounts), and still works.
            const raw: number | null = pg.ready && counts ? (counts.qf[x.k] === undefined ? 0 : counts.qf[x.k]) : 0;
            const cnt = raw ?? 0;
            const hidden = pg.ready && raw === null;
            return (
              // A chip with none to show still answers a tap: it says why at that moment (CLAUDE.md, button audit #20).
              <button
                key={x.k}
                type="button"
                className="m-fchip"
                aria-pressed={qf === x.k}
                disabled={!pg.ready && qf !== x.k}
                aria-disabled={pg.ready && !cnt && !hidden && qf !== x.k ? true : undefined}
                onClick={() => (pg.ready && !cnt && !hidden && qf !== x.k ? toast(`None of these companies ${QF_WORDS[x.k].are} yet.`) : setQf(qf === x.k ? null : x.k))}
                data-qf={x.k}
                data-count={pg.ready && !hidden ? cnt : undefined}
              >
                <Ic n={x.ic} />
                <span>
                  {x.l}
                  {hidden ? null : (
                    <>
                      {" "}
                      (<Count n={pg.ready ? cnt : null} />)
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="ph-only tg-phtools">
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={openIcp}>
            <Ic n="target" />
            My ideal client
          </button>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onTable}>
            <Ic n="sliders" />
            Full table
          </button>
        </div>
        <p className="m-eyebrow" style={{ marginTop: 22 }}>
          {tab === "opps" ? "Prioritized opportunities" : tab === "all" ? "All companies" : tab === "watching" ? "Watching" : pipeLabel}
          {/* With a filter on, the rows listed of the tab's own count: none of the tab's seven, say. All Companies with
              nothing on says no count at all, and with a filter on only the rows listed (owner decision 2026-12-13). */}
          {!scoped ? null : pg.ready && n != null && own != null && words.filters.length > 0 && own !== n ? (
            <>
              {" · "}
              <span data-list-n={n} data-list-own={own}>
                {n.toLocaleString("en-US")} of {own.toLocaleString("en-US")}
              </span>
            </>
          ) : (
            <>
              {" · "}
              <span data-list-n={pg.ready && n != null ? n : undefined} data-list-own={pg.ready && own != null ? own : undefined}>
                <Count n={pg.ready ? n : null} />
              </span>
            </>
          )}
        </p>
        <h2 className="m-h2 tg-h" data-list-head>{head}</h2>
        {tab === "opps" && !counts?.tabs.opps && !t.loading && (
          <p className="m-sub tg-why">Opportunities are companies hiring in your function, or a good fit for your practice with a way in. {c.me.icp ? "Widen your ideal client, or" : "Set your ideal client, or"} bring in who you know on Warm Paths.</p>
        )}

        {pg.failed ? (
          <ListFailed what="Your companies" retry={pg.retry} />
        ) : t.loading ? (
          // Tied to the read it waits on: it ends when the answer lands or fails, and past its patience offers Try again (REL-2).
          <Wait line={counts ? "Loading this list" : "Loading every company"} retry={pg.retry} shape="table" />
        ) : (
          // A table to assistive technology (table, rows, column headers, cells), laid out by the grid as before.
          // #tp-results: the shell's first Tab stop ("Skip to the page") lands on the companies themselves, so the first row's
          // Open is a few Tabs from the top, not 50 (features audit F20).
          <div className="m-table tg" role="table" aria-label={tab === "opps" ? "Prioritized opportunities" : tab === "all" ? "All companies" : tab === "watching" ? "Companies you watch" : "Companies in your pipeline"} id="tp-results" tabIndex={-1} aria-rowcount={n != null ? n + 1 : -1} aria-busy={pg.stale || undefined} data-pending={pg.pending || undefined} style={{ "--cols": cols } as CSSProperties}>
            <div className="m-thead" role="row" style={{ "--cols": cols } as CSSProperties}>
              <span role="columnheader">Company</span>
              <span role="columnheader" title={FIT_TIP}>
                Fit
                <Ic n="info" />
              </span>
              <span role="columnheader" title="The strongest sign this company needs your expertise now: an open role, else Crystal Ball's signal, else its past fractional hires.">
                Hiring signal
                <Ic n="info" />
              </span>
              <span role="columnheader">Your warm path</span>
              <span role="columnheader" className="tg-exp">Hired fractionals for</span>
              <span role="columnheader">
                <span className="sr-only">Actions</span>
              </span>
            </div>
            {rows.length ? (
              rows.map((r, at) => (
                <TRowView
                  key={r.i.c.id}
                  r={r}
                  cols={cols}
                  radar={radar.get(r.i.c.id) ?? null}
                  fn={fn}
                  onPipe={() => void addPipe(r)}
                  onHide={() => void hide(r)}
                  busy={acts.busy === r.i.c.id}
                  opened={pinned.has(r.i.c.id)}
                  flashing={flashId === r.i.c.id}
                  onOpening={() => setPinned((m) => (m.has(r.i.c.id) ? m : new Map(m).set(r.i.c.id, at)))}
                  onOpened={(away) => (away ? markOpened("targets", r.i.c.id) : flash(r.i.c.id))}
                />
              ))
            ) : empty ? (
              <div className="empty" role="row">
                <span role="cell" className="tg-empty" data-empty={empty.kind}>
                  <b>{empty.b}</b>
                  <span className="m-sub">{empty.s}</span>
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={empty.go}>
                    {empty.l}
                  </button>
                </span>
              </div>
            ) : null}
          </div>
        )}
        {!t.loading && hasMore && (
          <div className="tg-more" ref={endRef}>
            <button type="button" className="m-btn m-btn-secondary" disabled={pg.busy} aria-busy={pg.busy || undefined} onClick={pg.more}>
              {pg.busy ? "Loading 50 more" : `Show ${n != null && scoped ? Math.min(PAGE, n - rows.length) : PAGE} more`}
            </button>
            {/* "50 of 312" only on a scoped list: All Companies with nothing on never says how many there are. */}
            {pg.moreFailed ? (
              <span className="m-small" role="alert" data-more-failed>
                {failedBusy() ? BUSY_WORDS : "The next companies didn't load. Try again."}
              </span>
            ) : scoped && n != null ? (
              <span className="m-small">
                {rows.length.toLocaleString("en-US")} of {n.toLocaleString("en-US")}
              </span>
            ) : null}
          </div>
        )}
        {(counts?.hiddenN ?? 0) > 0 && (
          <p className="m-small tg-hidden">
            {plural(counts?.hiddenN ?? 0, "company", "companies")} hidden from these lists.{" "}
            <button type="button" className="u3-link" onClick={() => (c.me.ui3Hidden ?? []).forEach((id) => void c.act(ui3Action({ ui3Hide: { id, on: false } }), { quiet: true }))}>
              Show them again
            </button>
          </p>
        )}
      </div>
    </PageShell>
  );
}

export function TRowView({ r, cols, radar, fn, onPipe, onHide, busy, opened, flashing, onOpening, onOpened }: { r: TRow; cols: string; radar: import("@/lib/radar/types").RadarRow | null; fn: string | null; onPipe: () => void; onHide: () => void; busy: boolean; /** Opened from this list just now: it stays in its row, marked. */ opened?: boolean; /** Highlighted for a moment: just opened in its row, or the member is back from its page. */ flashing?: boolean; onOpening?: () => void; /** It opened: in its row (`away` false), or its page opened (`away` true). */ onOpened?: (away: boolean) => void }) {
  const c = useApp();
  // One click opens it: the button waits for that answer (no second request, no second toast).
  const [opening, setOpening] = useState(false);
  const [sheet, setSheet] = useState<"draft" | "refer" | null>(null);
  /** The company's own link in the row: where focus goes once it opens in place, so a keyboard member keeps their place (F19). */
  const coRef = useRef<HTMLAnchorElement>(null);
  const openIt = async () => {
    if (opening) return;
    setOpening(true);
    onOpening?.();
    let ok = false;
    try {
      ok = !!(await ui.unlock({ entity: "company", id: i.c.id, field: "identity" }));
      if (ok) onOpened?.(false);
    } finally {
      setOpening(false);
    }
    // The open button is gone with the lock: focus stays on this row (its name, now open), never back at the top of the page.
    if (ok) requestAnimationFrame(() => requestAnimationFrame(() => coRef.current?.focus()));
  };
  const ui = useUi();
  const acts = useCoActs();
  const i = r.i;
  const deal = useDeal(i.c.id);
  // The one way in and next step (lib/company/record.ts), once it is here: the same person and button as every page.
  const record = useRecord(i.c.hidden ? null : i.c.id);
  const live = deal && (pastTarget(deal) || askedOf(deal)) && !["lost", "notnow"].includes(deal.stage) ? nextOf(deal, memberToday()) : null;
  // Trial, Pro and Close name every company (the trial's locked ones by CompanyRec.shownName); Free describes a locked one by its facts, never "Locked company".
  const name = i.c.hidden ? (i.c.shownName ?? coTitle(i)) : coName(i);
  // Its page opens over the list: the row keeps its place, and is shown again on the way back.
  const open = () => (onOpening?.(), onOpened?.(true), c.openCompany(i.c.id));
  // Hiring for the member's function (gold), else Crystal Ball's predicted signal, else an open role in another function, else past hires.
  const pred = radar ? predicted([radar])[0] ?? null : null;
  const sig: { ic: IconName; cls: string; b: string; s: string | null } = r.role && r.hire
    ? { ic: "brief", cls: "gold", b: r.role.title, s: [workBeside(r.role.title, r.role.work), r.role.dated, r.role.rate].filter(Boolean).join(" · ") || null }
    : pred
      ? ((lead) => ({ ic: "trend", cls: "", b: oppTitle(pred, fn, lead), s: pred.lines[0] ? sigShown({ kind: pred.kinds[0], line: pred.lines[0] }, fn, lead).split(" · ")[0] : null }))(leaderOfRec(i.c, fn))
      : r.role
        ? { ic: "brief", cls: "", b: `${roleLabel(r.role.title, r.role.work)}: ${r.role.title}`, s: [fn ? `Outside ${fn}` : null, r.role.dated].filter(Boolean).join(" · ") || null }
        : i.c.friendly.fractional
        ? { ic: "loop", cls: "forest", b: `Hired ${plural(i.c.friendly.fractional, "fractional")} before`, s: i.c.friendly.functions.slice(0, 2).join(", ") || null }
        : { ic: "eye", cls: "", b: "No signal yet", s: "Merlin is watching" };
  // The one why now (lib/company/record.ts), wherever there is a signal in the member's function: the words of Home and the company page.
  const why = useMemo(() => ((r.role && r.hire) || pred ? reasonFor(i, radar ?? null, c.me, memberToday(), i.c.hidden ? (i.c.shownName ?? null) : i.c.name) : null), [i, radar, c.me, !!pred, r.role, r.hire]); // eslint-disable-line react-hooks/exhaustive-deps
  if (why) (sig.b = why.line), (sig.s = why.signal);
  // Opportunity evidence (lib/opportunity.ts) on every company that could be a client: never the member's own.
  // A company Merlin says to skip reads "Skip for now" in place of the marks.
  const opp = useMemo(() => (!r.own ? oppOfRow(r, radar, c.me) : null), [r, radar, c.me]);
  const warm = isWarm(r.warm) ? r.warm : null;
  const person = warm?.person;
  const fns = i.c.friendly.functions;
  // Who decides there, by name, where the member sees one (a decision maker first): the person a direct note goes to.
  const decider = i.c.hidden ? null : [...i.people].filter((x) => x.p.cells.name?.s === "value" && decidesFor(x.p, c.me.function, i.c.name, sizeOnFile(i.c))).sort((a, b) => Number(/decision maker|hiring/i.test(cellV(b.p.cells.relationship))) - Number(/decision maker|hiring/i.test(cellV(a.p.cells.relationship))))[0] ?? null;
  const deciderRef: PersonRef | null = decider ? { companyId: i.c.id, recordId: decider.p.id, label: cellV(decider.p.cells.name), named: true } : null;
  const personRef: PersonRef | null = person ? { companyId: null, label: person.name, named: true, sub: person.sub, how: warm?.via ? [warm.via] : [] } : null;
  // Give to get: at most two facts missing here, the most valuable first, only where adding earns now.
  // A company open to the member whose industry they can act on: its line sits under the link, with the industry a button.
  const indNow = !i.c.hidden ? shown(i.c.cells.industry) : null;
  const tapInd = indNow && coLine(i).startsWith(indNow) && factTappable(i.c.id, "industry", i.c.cells.industry, ui) ? indNow : null;
  const gives = rowGives(c.me, { id: i.c.id, hidden: !!i.c.hidden, own: !!i.c.added || i.engs.some((e) => e.yours), cells: i.c.cells, people: i.people, fitMissing: r.fit.traits.filter((t) => t.unknown && t.fact).map((t) => t.fact!) });
  return (
    <div className={`m-tr${opened ? " tg-opened" : ""}${flashing ? " row-flash" : ""}`} role="row" style={{ "--cols": cols } as CSSProperties} data-opened={opened ? "1" : undefined} data-row={i.c.id}>
      <div className="tg-cocell" role="cell">
      <a
        ref={coRef}
        className="m-co"
        href={`?c=${encodeURIComponent(i.c.id)}`}
        onClick={(e) => {
          if (!ownClick(e)) return;
          e.preventDefault();
          open();
        }}
      >
        <CoLogo i={i} s={42} />
        <div>
          <span className="m-name">
            {/* A locked company says so in its name and its lock: no second "Locked" chip to squeeze the name (F29). */}
            <span title={i.c.hidden ? (i.c.empty ? "Not opened yet. It opens free." : i.c.shownName ? `Not opened yet. Open it free to see its website and ${noPostingHere(i) ? "open roles" : "job postings"}.` : `Not opened yet. Open it to see its name, website and ${noPostingHere(i) ? "open roles" : "job postings"}.`) : undefined}>{name}</span>
          </span>
          {!tapInd && <small>{coLine(i)}</small>}
        </div>
      </a>
      {/* The industry opens its fact sheet right here (confirm, fix or report), so the full record is optional. */}
      {tapInd && (
        <small className="tg-coline">
          <FactTap companyId={i.c.id} field="industry" cell={i.c.cells.industry}>
            {tapInd}
          </FactTap>
          {coLine(i).slice(tapInd.length)}
        </small>
      )}
      {opp?.skip ? (
        <small className="tg-skip" data-opp-skip={opp.skip.why} title={opp.skip.head}>
          Skip for now
        </small>
      ) : opp ? (
        <OppStrip opp={opp} sm onOpen={() => (setCompanyIntent(i.c.id, "evidence"), open())} href={`?c=${encodeURIComponent(i.c.id)}`} />
      ) : null}
      <GiveChips gives={gives} />
      </div>
      <span className="m-ph-z" role="cell">
        <FitRing fit={r.fit} />
      </span>
      <div className="m-opp" role="cell">
        <Ic n={sig.ic} className={sig.cls} />
        <div>
          <b title={sig.b}>{sig.b}</b>
          {sig.s && <small>{sig.s}</small>}
        </div>
      </div>
      {/* The way in is one cell; its wrapper takes no place in the grid (display: contents). */}
      <div role="cell" className="u3-cellc">
      {live ? (
        // Something went out already: where the deal stands, never a first note again.
        <button type="button" className="m-intro" data-deal-step onClick={() => setSheet("draft")}>
          <Av name={askedOf(deal)?.by ?? deal!.to.name ?? ""} s={36} hid={!(askedOf(deal)?.by ?? deal!.to.name)} />
          <span>
            <b>{live.title}</b>
            <small>{live.due || dealWord(deal)}</small>
          </span>
        </button>
      ) : warm && person && personRef ? (
        // The person is a button of their own (their card: contact details, Message, Draft a note); the words open the path.
        <span className="m-intro">
          <PersonBtn r={personRef}>
            <Av name={person.name} s={36} />
          </PersonBtn>
          <button type="button" className="m-intro-t" onClick={() => (setWarmFocus(i.c.id), c.openPage("warm"))}>
            <b>{warm.direct ? <>Write to <em>{person.name.split(" ")[0]}</em> yourself</> : <>1 intro via <em>{person.name.split(" ")[0]}</em></>}</b>
            <small>{person.sub ?? warm.wayType ?? warm.way ?? "A way in"}</small>
          </button>
        </span>
      ) : warm ? (
        <button type="button" className="m-intro" onClick={() => (setWarmFocus(i.c.id), c.openPage("warm"))}>
          <Av name="" s={36} hid />
          <span>
            <b>{warm.via}</b>
            <small>{warm.wayType ?? warm.way ?? "A way in"}</small>
          </span>
        </button>
      ) : r.lockedWay ? (
        <button type="button" className="m-intro" disabled={opening} aria-busy={opening || undefined} onClick={() => void openIt()}>
          <span className="m-av hid" style={{ "--s": "36px" } as CSSProperties} aria-hidden="true">
            <Ic n="route" />
          </span>
          <span>
            <b>A way in waits here</b>
            <small>A contact or connection. Open the company to see who</small>
          </span>
        </button>
      ) : r.ways?.n ? (
        <button type="button" className="m-intro" onClick={() => (setWarmFocus(i.c.id), c.openPage("warm"))}>
          <span className="m-av hid" style={{ "--s": "36px" } as CSSProperties} aria-hidden="true">
            <Ic n="route" />
          </span>
          <span>
            <b>{plural(r.ways.n, "way")} in</b>
            <small>{r.ways.first ? "Through your contacts and connections" : "Through people they know"}</small>
          </span>
        </button>
      ) : decider && deciderRef ? (
        <span className="m-intro">
          <PersonBtn r={deciderRef}>
            <Av name={deciderRef.label!} s={36} />
            <span>
              <b>{deciderRef.label}</b>
              <small>{cellV(decider.p.cells.title) || cellV(decider.p.cells.relationship) || "On file here"} · a direct note</small>
            </span>
          </PersonBtn>
        </span>
      ) : (
        <span className="m-intro">
          <span className="m-av hid" style={{ "--s": "36px" } as CSSProperties} aria-hidden="true">
            <Ic n="person" />
          </span>
          <span>
            <b>No path yet</b>
            <small>Start with a direct note</small>
          </span>
        </span>
      )}
      {/* Gmail was busy with a note here: Merlin tries again, and the row says so (audit b7). */}
      <SendRetry company={i.c.id} />
      </div>
      <div className="m-chips m-ph-hide tg-exp" role="cell">
        {fns.length ? (
          <>
            <Chip sm>{fns[0]}</Chip>
            {fns.length > 1 && (
              <Chip sm kind="soft" title={fns.join(", ")}>
                +{fns.length - 1}
              </Chip>
            )}
          </>
        ) : (
          <span className="m-small">None on file</span>
        )}
      </div>
      <div className="m-rowact" role="cell">
        {/* The one action set, in its one order (coActs.ts): Open, Add to pipeline, Draft a note, Refer it; then More. */}
        {clientOf(c.me, i.c.id) && !r.open ? (
          <span className="m-btn m-btn-done" data-co-act="pipeline" data-client>
            <Ic n="check" />
            {YOUR_CLIENT}
          </span>
        ) : r.inPipe ? (
          <span className="m-btn m-btn-done" data-co-act="pipeline">
            <Ic n="check" />
            {dealWord(deal)}
          </span>
        ) : i.c.hidden && i.c.empty ? (
          // Nothing is on file there: it opens for 0 credits on every plan, outside the trial's opens of the day.
          <button type="button" className="m-btn m-btn-secondary" data-co-act="open" data-open-empty aria-label={`${OPEN_EMPTY}: ${name}`} disabled={opening} aria-busy={opening || undefined} onClick={() => void openIt()}>
            {OPEN_EMPTY}
          </button>
        ) : i.c.hidden && lockedPairOn(c.me, !!ui.fitsLocked?.(i.c.id)) ? (
          // Free, and it fits their ideal client: the two choices (LockedPair.tsx).
          <span data-co-act="open">
            <LockedPairCell id={i.c.id} className="m-btn m-btn-secondary" label={OPEN_FOR} />
          </span>
        ) : i.c.hidden && proOpensUsed(c.me) ? (
          // The trial at its daily cap: no price and no open the server would refuse, the one answer (P12) where the click was.
          <button type="button" className="m-btn m-btn-secondary" data-co-act="open" disabled title={cappedCount(c.me.proOpens?.of)} aria-label={cappedCount(c.me.proOpens?.of)} data-capped>
            {CAPPED_SHORT}
          </button>
        ) : i.c.hidden ? (
          // A locked company opens first (F10): one verb, Open, with its price on the button; the question before the spend says the same words.
          <button type="button" className="m-btn m-btn-secondary" data-co-act="open" title={freeCompanyNow(c.me) ? `Opens free: its name, website, ${noPostingHere(i) ? "open roles" : "job posting"} and who held the seat.` : `${OPEN_FOR}: its name, website, ${noPostingHere(i) ? "open roles" : "job posting"} and who held the seat. Merlin asks before it spends.`} aria-label={freeCompanyNow(c.me) ? `Open ${name} free` : `${OPEN_FOR}: ${name}`} disabled={opening} aria-busy={opening || undefined} onClick={() => void openIt()}>
            {freeCompanyNow(c.me) ? "Open free" : OPEN_FOR}
          </button>
        ) : (
          <button type="button" className="m-btn m-btn-primary" data-co-act="pipeline" disabled={busy} aria-busy={busy} onClick={onPipe}>
            {CO_ACT_WORDS.pipeline}
          </button>
        )}
        {/* One main button per row: Draft a note and Refer it open from the three-dot menu. */}
        <span className="tg-quick" data-co-act="draft">
          {sheet === "draft" && <NextStepSheet id={i.c.id} rec={record} onClose={() => setSheet(null)} />}
        </span>
        {!i.c.hidden && (
          <span className="tg-quick" data-co-act="refer">
            <PassButton company={i.c.id} from="record" open={sheet === "refer"} onClose={() => setSheet(null)} />
          </span>
        )}
        <RowMenu
          label={`More for ${name}`}
          title={name}
          items={[
            { icon: "send", label: stepWords(record, deal) ?? "Write a note", sub: i.c.hidden ? "Open the company first" : live ? dealWord(deal) : "In your voice, sent only by you", disabled: !!i.c.hidden, onClick: () => setSheet("draft") },
            { icon: "team" as const, label: "Refer it to a fractional", sub: "Not your fit?", onClick: () => setSheet("refer") },
            { icon: "building", label: "Open company", sub: i.c.hidden ? "Locked company" : "Fit, need, who you know", onClick: open },
            { icon: "eye", label: i.c.following ? "Watching" : "Watch", sub: i.c.following ? "Stop watching it" : "Tell me when it moves", onClick: () => void acts.follow(i.c.id, !i.c.following) },
            { icon: "route", label: "Find my warmest introduction", sub: warm || r.ways?.n ? "See the path in" : "No warm path yet", disabled: !warm && !r.ways?.n, onClick: () => (setWarmFocus(i.c.id), c.openPage("warm")) },
            { icon: "hide", label: "Hide", sub: "Leave it out of these lists", onClick: onHide },
          ]}
        />
      </div>
    </div>
  );
}
