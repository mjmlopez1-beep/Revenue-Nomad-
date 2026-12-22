"use client";

import { PageShell } from "./frames";
import { CoLink } from "../CoLink";

/**
 * Crystal Ball in the new design (find-design/v5 flagship): the editorial top with the count, the
 * new ones and the ideal client; Your strongest companies right now (owner, 2026-12-11: one plain row a
 * company, its strength, why now with its date in words, and Add to targets; the timeline of dots beside
 * it "doesn't add any value"); tabs by the kind of signal; and one row a company with the opening its strongest signal
 * points at, how it fits the member's practice (and the buying signals, apart), Explore (Crystal Ball's own open: free on Trial and Pro, one a
 * day on Free, else the record with its price), Watch (follow) and Why it matters (every signal,
 * dated, why now, where Merlin found it, and how it fits).
 *
 * Everything else Crystal Ball does today (the ranges' table with its columns, picking rows, What
 * counts most, Not for me, delivery) is one click away in "Table and tuning": today's page, in the shell.
 *
 * Two views at the top, Signals and Lookalikes (owner, 2026-12-15: Lookalikes moved here when Find was retired):
 * companies like the member's past clients, or like any company they pick (ui3/Lookalikes.tsx). Any part of the
 * app opens it with openLookalikes (shell/pages.tsx), which sets the view (crystalView.ts).
 */
import { HowThis } from "../HowThis";
import { Count } from "../loadState";
import { BallArt } from "../ball";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { leadWithMoves } from "@/lib/moves";
import { useTodayMoves } from "./marketData";
import { crystalView, onCrystalView, setCrystalView, type CrystalView } from "./crystalView";
import dynamic from "next/dynamic";
import { NO_SIGNALS_TODAY, RADAR_RANGES, freeCapWords, RANGE_RULE, STRENGTH_LEGEND, sigIsNew, type RadarRange, type RadarRow, type RadarSigView } from "@/lib/radar/types";
import { TUNE_GROUPS, tuneGroupOf, type TuneGroup } from "@/lib/radar/tune";
import { takeOpenedActNow, useApp } from "../shell/pages";
import { useCrystalClick } from "../CrystalOpen";
import { kindLabel, leadSig, sigLine, sigParts, sigShown, sigWhen, sourcesLine, strengthOf, todayOnly, whyLine } from "../crystal/crystalModel";
import { gapWords, leaderOfRec, whoLeadsAsk } from "@/lib/read/leaderStatus";
import { crystalButton, pipeAddable } from "../todayModel";
import { useUi } from "../ui";
import { shown, type CoInfo } from "../model";
import { wayInKind } from "@/lib/wayIn";
import { seatIsCurrent } from "@/lib/moves";
import { useUi3Head } from "./head";
import { goTargets, pipeAddedToast, useCoActs } from "./data";
import { useTargetIds } from "../pipelineStore";
import { useToast } from "../../ui/shared";
import { Ic } from "./icons";
import { Av, Band, Chip, CoLogo, FitRing, RowMenu, Traits, Wait } from "./parts";
import { openPlans } from "../Billing";
import { FITS_IDEAL, NOT_IN_FIT, coFacts, coLine, coTitle, fit7, fitCountWhy, openRole, plural } from "./model";
import { oppTitle } from "./Home";
import { ActNowPanel, MySignalsSheet, actNowRows, loadActNow, useActNow } from "./ActNow";
import { TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { cappedCount } from "@/lib/priceWords";
import { DraftBtn, PersonBtn, useClayBack } from "./PersonCard";
import { PassButton } from "../PeerSheets";
import { CO_ACT_WORDS } from "./coActs";
import { dealWord, pastTarget, useDeal } from "./dealState";
import { NextStepSheet, stepWords } from "./NextStep";
import { useRecord } from "./recordStore";
import { useKnown } from "../network/usePaths";
import { GROUP_HELP, GROUP_TONE, GROUP_WORD, STRENGTHS, STRENGTH_HELP, strengthHelp, type Strength as StrengthWord } from "./signalWords";
import { HistoryCards } from "../history/History";
import "./crystal.css";

const Lookalikes = dynamic(() => import("./Lookalikes").then((m) => m.Ui3Lookalikes), { ssr: false, loading: () => <Wait line="Loading lookalikes" shape="cards" /> });
const Legacy = dynamic(() => import("../crystal/CrystalBall").then((m) => m.CrystalBallPage), { ssr: false, loading: () => <Wait line="Reading your Crystal Ball" shape="list" /> });

/** Each tab in a sentence, for its tooltip: what puts a company under it, and why it matters (signalWords.ts). */
const GROUP_TIP: Record<TuneGroup, string> = Object.fromEntries(TUNE_GROUPS.map((g) => [g.key, GROUP_HELP[g.key]])) as Record<TuneGroup, string>;
/** Cards drawn at first, and added by each Show more (owner audit 2026-12-03: 167 cards at once made a 210,000 character page). */
export const CB_PAGE = 20;
let tableMode = false;

interface CRow {
  row: RadarRow;
  i: CoInfo;
  fresh: boolean;
  group: TuneGroup;
  /** Its place among Today's moves (1 to 3), 0 when it is not one. */
  move?: number;
}

export function Ui3Crystal() {
  const c = useApp();
  const s = c.shell;
  // Another range on its way (Today, 7 days, 30 days): the page stays, drawn from the last answer, its list dimmed and
  // its counts held back until the new one lands (UX-17). It was the whole-page loader for seconds.
  const pend = !s.radar.data && !!s.radar.pending && !!s.radar.stale?.range;
  const view = s.radar.data ?? (pend ? s.radar.stale : null);
  const me = c.me;
  const fn = view?.function ?? me.function ?? null;
  const [table, setTable] = useState(tableMode);
  const cview = useSyncExternalStore(onCrystalView, crystalView, () => "signals" as const);
  const likeCrumbs = [{ label: "Crystal Ball", href: "#", go: () => setCrystalView("signals") }];
  useUi3Head(cview === "lookalikes" ? likeCrumbs : [], cview === "lookalikes" ? "Lookalikes" : table ? "Crystal Ball · Table and tuning" : "Crystal Ball");
  useClayBack();
  const flip = (on: boolean) => ((tableMode = on), setTable(on));

  const today = view?.today ?? new Date().toISOString().slice(0, 10);
  // Every company with a signal, open roles included: an open fractional role in the member's function is the strongest
  // signal there is (lib/radar/match.ts ROLE_P), so it counts here and in What Merlin watches, first.
  // Today's moves, the one list Home and Your market read (marketData.ts useTodayMoves), on top in their order and
  // labelled from it; the server's own list only until the day is here (owner retest: four "Today's move" labels while Home had none).
  const tm = useTodayMoves();
  const moveIds = useMemo(() => (tm.ready ? tm.ids : (view?.todayMoves ?? [])), [tm.ready, tm.ids, view?.todayMoves]);
  const feed = useMemo(() => leadWithMoves(view?.rows ?? [], moveIds.filter((id) => (view?.rows ?? []).some((r) => r.id === id))), [view, moveIds]);
  const all: CRow[] = useMemo(
    () =>
      feed
        .map((row) => ({ row, i: c.byId.get(row.id) }))
        .filter((x): x is { row: RadarRow; i: CoInfo } => !!x.i)
        // New this week: a signal that happened this week (its own day), or, with no day of its own, one Merlin first saw this
        // week (lib/radar/types.ts sigIsNew). One Merlin doesn't know the age of is never new.
        .map(({ row, i }) => ({ row, i, fresh: (row.sigs ?? []).some((g) => sigIsNew(g, today)), group: row.kinds.includes("role") ? "role" : tuneGroupOf(row.kinds[0]), move: moveIds.indexOf(row.id) + 1 })),
    [feed, c.byId, today, moveIds],
  );
  // Today means today: only the companies with a signal dated today, or the latest with that said plainly.
  const todayCut = useMemo(() => (view?.range === "today" ? todayOnly(all.map((r) => ({ ...r, sigs: r.row.sigs ?? [] })), today) : null), [all, view?.range, today]);
  const rows: CRow[] = todayCut ? todayCut.rows : all;
  const newN = rows.filter((r) => r.fresh).length;
  // My signal engine (RN_SIGNALS): Act now, its own tab, and My signals. Nothing of it while it is off for the member.
  const signals = !!me.signals;
  const act = useActNow(signals);
  // A new function or ideal client reads Act now again at once (Crystal Ball's own list reloads with them, TradingPost
  // useRadarDay): every ideal client has its own signals (owner, 2026-12-01).
  const icpKey = JSON.stringify([me.function ?? null, me.icp ?? null, me.before ?? null]);
  const icpWas = useRef(icpKey);
  useEffect(() => {
    if (icpWas.current === icpKey) return;
    icpWas.current = icpKey;
    if (signals) void loadActNow(true);
  }, [icpKey, signals]);
  const [mySignals, setMySignals] = useState(false);
  const [kind, setKind] = useState<"all" | "new" | "actnow" | TuneGroup>("all");
  // An Act now link (the Monday summary's, ?p=radar&actnow=1) opens on Act now, once.
  useEffect(() => {
    if (signals && takeOpenedActNow()) setKind("actnow");
  }, [signals]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const list = rows.filter((r) => kind === "all" || (kind === "new" ? r.fresh : r.group === kind));
  // The first CB_PAGE cards, then CB_PAGE more a tap: a new tab, company or range starts again from the first.
  const [showN, setShowN] = useState(CB_PAGE);
  useEffect(() => setShowN(CB_PAGE), [kind, view?.range]);
  const page = list.slice(0, showN);
  const groups = TUNE_GROUPS.map((g) => ({ k: g.key, n: rows.filter((r) => r.group === g.key).length })).filter((g) => g.n > 0);
  // Act now is the part of All that passes the member's signal rules: counted from the same companies All lists.
  const inBall = useMemo(() => new Set(rows.map((r) => r.row.id)), [rows]);
  const actN = actNowRows(act.data, inBall).length;
  // Hiring in the member's function now, but outside their ideal client: Target companies lists them, Crystal Ball doesn't.
  // Said here, so a short list here never reads as "nobody is hiring" (owner beta, 2026-12-03: 0 here, 19 there).
  // Until the whole table is here this would count low, so it waits for it (the page itself may already be drawn, below).
  const outside = useMemo(() => (c.waiting ? 0 : fn ? c.infos.filter((i) => !inBall.has(i.c.id) && openRole(i, fn)?.mine).length : 0), [c.infos, inBall, fn, c.waiting]);

  const crystalClick = useCrystalClick();
  const explore = useCallback((r: CRow) => void crystalClick(r.row.id, !!r.i.c.hidden, () => c.openCompany(r.row.id)), [crystalClick, c]);
  const acts = useCoActs();

  // Lookalikes: Crystal Ball's second view, with the switch at its top.
  if (cview === "lookalikes") return <Lookalikes onBack={() => setCrystalView("signals")} crumbs={likeCrumbs} head={<ViewSwitch on="lookalikes" />} />;

  if (table)
    return (
      <>
        <div className="u3 u3-backbar">
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => flip(false)}>
            <Ic n="back" />
            Back to the overview
          </button>
        </div>
        <PageShell template="list" legacy className="wb-host cb-host">
          <Legacy />
        </PageShell>
      </>
    );

  // Its companies are matched to the whole table (c.byId): until that is here, every count would read low (trust audit, 2026-12-04).
  // The first screen carries every company this list names (lib/firstPage.ts radarIds), so the page draws from it while the
  // whole table is still on its way (PERF-1). Only when every row has its record: one missing and the counts would read low.
  const early = c.waiting && feed.length > 0 && all.length === feed.length;
  if (!view || (c.waiting && !early))
    return (
      <PageShell template="list">
        {c.waiting && c.fullFailed ? (
          <div className="u3-wrap empty" role="alert">
            <b>Crystal Ball didn&apos;t load.</b>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={c.fullFailed}>
              Try again
            </button>
          </div>
        ) : !view && s.radar.failed ? (
          <div className="u3-wrap empty">
            <b>Crystal Ball didn&apos;t load.</b>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={s.radar.reload}>
              Try again
            </button>
          </div>
        ) : (
          <Wait big line="Reading your Crystal Ball" shape="list" head="Crystal Ball" />
        )}
      </PageShell>
    );

  // No ideal client set: Crystal Ball ranks any company by its signals (lib/radar anyCompany), so the page says that, never
  // "your ideal client" while the fit reads "–" (owner release gate 2026-12-04).
  const anyCo = !!view.anyCompany;
  // The chip says what it opens (UX-11): it is the way to the ideal client, not a filter on this list.
  const icpWords = anyCo ? "Set your ideal client" : "Edit ideal client";
  const icpTitle = `${fn && fn !== "Other" ? `${fn}. ` : ""}Your function and ideal client decide what Crystal Ball watches. Change them in your profile.`;
  const ranges = (view.ranges ?? []).filter((r) => RADAR_RANGES.some((x) => x.range === r.range));

  return (
    <PageShell template="list">
      <div className="u3-wrap">
        <ViewSwitch on="signals" />
        <Band
          title="Crystal Ball"
          lede={
            // The owner's line (test-crystal-beta). Any company: the same, one line; the chip beside it sets the ideal client.
            anyCo
              ? "Any company, where signals show it may be planning or ready for its next fractional hire."
              : "Companies that fit your ideal client profile, where signals show they may be planning or ready for their next fractional hire."
          }
          // The terrace band: a door lit while there are signals.
          terrace={{ lit: rows.length > 0, arches: 4 }}
          extra={
            <div className="cb-meta">
              <Count n={pend ? null : rows.length} className="m-bignum" />
              <span>{rows.length === 1 ? "company showing early signals" : "companies showing early signals"}</span>
              {newN > 0 && !pend && (
                <Chip kind="gold" dot>
                  {newN} new this week
                </Chip>
              )}
              <button type="button" className="m-chip soft" onClick={c.openProfile} title={icpTitle}>
                <Ic n="sliders" />
                {icpWords}
              </button>
              {ranges.length > 1 && view.range && (
                <span className="m-seg cb-range" role="group" aria-label="Range" aria-busy={pend || undefined}>
                  {ranges.map((r) => (
                    <button key={r.range} type="button" aria-pressed={(pend ? s.radar.asked : view.range) === r.range} onClick={() => s.setRadarRange(r.range as RadarRange)}>
                      {RADAR_RANGES.find((x) => x.range === r.range)!.label.replace("Last ", "")}
                    </button>
                  ))}
                </span>
              )}
            </div>
          }
        />

        {!view.ready ? (
          <section className="m-panel">
            <div className="m-panel-b empty">
              <b>Tell Merlin your function.</b>
              <span className="m-sub">Crystal Ball watches for signs a company needs you.</span>
              <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={c.openProfile}>
                Set your function
              </button>
            </div>
          </section>
        ) : (
          <div className="cb-body" data-pending={pend || undefined} aria-busy={pend || undefined}>
            {view.trialCap && (
              <p className="m-small cb-cap" data-trial-cap>
                {cappedCount(TRIAL_OPENS_DAILY)}
              </p>
            )}
            {view.total ? (
              // Free: the top 10, described and never named (lib/moves.ts crystalList). Said once, with the plan that shows all.
              <p className="m-small cb-cap" data-free-cap>
                {freeCapWords(view.total)}{" "}
                <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => openPlans("crystal")}>
                  See Pro
                </button>
              </p>
            ) : null}
            {todayCut?.none && (
              <p className="m-small cb-today-none" role="status" data-today-none>
                {NO_SIGNALS_TODAY}
              </p>
            )}
            {outside > 0 && (
              <p className="cb-outside" data-outside>
                <span>
                  <strong>{plural(outside, "more company is", "more companies are")} hiring for {fn} right now</strong>, {anyCo ? "not in this list" : "outside your ideal client"}.
                </span>
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => goTargets(c)}>
                  See them in Companies
                </button>
              </p>
            )}
            {rows.length > 0 && <Strongest rows={rows} today={today} fn={fn} onOpen={explore} />}

            <div className="cb-tabs">
              <div className="m-tabs" role="tablist" aria-label="Kind of signal">
                <Tab on={kind === "all"} n={pend ? null : rows.length} onClick={() => setKind("all")} tip="Every company in your Crystal Ball. The other tabs are parts of this list.">
                  All
                </Tab>
                {signals && (
                  <Tab on={kind === "actnow"} n={pend ? null : actN} onClick={() => setKind("actnow")} tip="The companies in All that pass your signal rules (My signals): the ones to approach now.">
                    Act now
                  </Tab>
                )}
                <Tab on={kind === "new"} n={pend ? null : newN} onClick={() => setKind("new")} tip="Companies in All where a signal happened in the last 7 days.">
                  New this week
                </Tab>
                {groups.map((g) => (
                  <Tab key={g.k} on={kind === g.k} n={pend ? null : g.n} onClick={() => setKind(g.k)} tip={GROUP_TIP[g.k]}>
                    {GROUP_WORD[g.k]}
                  </Tab>
                ))}
              </div>
              <div className="m-toolbar">
                {kind !== "actnow" && (
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => flip(true)}>
                    <Ic n="sliders" />
                    Table and tuning
                  </button>
                )}
              </div>
            </div>
            {kind !== "actnow" && rows.length > 0 && <SignalKey groups={groups.map((g) => g.k)} />}
            {/* Which date Today, 7 days and 30 days count on, said once (QA audit DATA-7). */}
            {kind !== "actnow" && rows.length > 0 && view.range && (
              <p className="m-sub cb-range-rule" data-range-rule>
                {RANGE_RULE}
              </p>
            )}
            {kind === "actnow" && <ActNowPanel inBall={inBall} onSettings={() => setMySignals(true)} />}
            {mySignals && <MySignalsSheet onClose={() => setMySignals(false)} />}

            {kind !== "actnow" && <div className="m-table opps">
              {list.length ? (
                page.map((r) => (
                  <OppRow
                    key={r.row.id}
                    r={r}
                    fn={fn}
                    today={today}
                    open={!!open[r.row.id]}
                    onWhy={() => setOpen((o) => ({ ...o, [r.row.id]: !o[r.row.id] }))}
                    onExplore={() => explore(r)}
                    onWatch={() => void acts.follow(r.row.id, !r.i.c.following)}
                  />
                ))
              ) : pend ? (
                <Wait line="Reading your Crystal Ball" retry={s.radar.reload} shape="list" rows={4} />
              ) : (
                <div className="empty">
                  {/* Merlin speaks: its crystal ball over the words (../ball.tsx). */}
                  <BallArt size={144} />
                  <b>{rows.length ? "Nothing here this week." : "No early signals yet."}</b>
                  <span className="m-sub">{rows.length ? "Merlin shows it the week it appears." : "A wider ideal client brings more companies in."}</span>
                  {rows.length ? (
                    <button type="button" className="m-btn m-btn-secondary" data-empty-fix onClick={() => setKind("all")}>
                      See every company
                    </button>
                  ) : (
                    <button type="button" className="m-btn m-btn-secondary" data-empty-fix onClick={c.openProfile}>
                      {anyCo ? "Set your ideal client" : "Change your ideal client"}
                    </button>
                  )}
                </div>
              )}
            </div>}
            {kind !== "actnow" && list.length > page.length && (
              <div className="cb-more" data-more>
                <span className="m-small">
                  Showing {page.length} of {list.length} companies.
                </span>
                <button type="button" className="m-btn m-btn-secondary" onClick={() => setShowN((n) => n + CB_PAGE)}>
                  Show {Math.min(CB_PAGE, list.length - page.length)} more
                </button>
              </div>
            )}
            {/* Warm paths from your history (app/post/history): beside the daily signals, never in their count. Nothing with both switches off. */}
            {kind !== "actnow" && <HistoryCards />}
            {kind !== "actnow" && !pend && list.length < 6 && <Watching rows={rows} fn={fn} any={anyCo} onProfile={c.openProfile} onKind={(k) => setKind(k)} />}
          </div>
        )}
      </div>
    </PageShell>
  );
}

/** Crystal Ball's two views: the companies showing signals, and Lookalikes (companies like a client or any company picked). */
function ViewSwitch({ on }: { on: CrystalView }) {
  return (
    <div className="m-seg cb-views" role="group" aria-label="Crystal Ball view" data-crystal-views>
      <button type="button" aria-pressed={on === "signals"} onClick={() => setCrystalView("signals")}>
        <Ic n="trend" />
        Signals
      </button>
      <button type="button" aria-pressed={on === "lookalikes"} onClick={() => setCrystalView("lookalikes")} data-crystal-lookalikes>
        <Ic n="layers" />
        Lookalikes
      </button>
    </div>
  );
}

/** `n` null: the count is not known yet (another range on its way), drawn as a skeleton, never the last range's number. */
function Tab({ on, n, onClick, children, tip }: { on: boolean; n: number | null; onClick: () => void; children: ReactNode; tip?: string }) {
  return (
    <button type="button" className="m-tab" role="tab" aria-selected={on} onClick={onClick} title={tip}>
      {children} <Count n={n} className="m-tc" />
    </button>
  );
}

/* ---------- Your strongest companies right now ---------- */

/** Companies in the top list: the first of the ranked list (the server ranks them, lib/radar radarView). */
const TOP_N = 8;

/**
 * Add to targets from a row (the one verb, on every surface, coActs.ts): a company the member can see goes in; a locked one
 * that opens free for the member (the trial below its cap, Free's first move today) opens, then goes in, in one tap (Getting
 * started's Pick your first target step, journey.ts: "Explore a company you have a warm way into and move it to your pipeline").
 */
function usePipeAdd(i: CoInfo) {
  const c = useApp();
  const inPipe = useTargetIds().has(i.c.id);
  const deal = useDeal(i.c.id);
  const acts = useCoActs();
  const toast = useToast();
  const ui = useUi();
  const addPipe = async () => pipeAddedToast(toast, await acts.addPipe(i.c.id), { id: i.c.id, openCompany: c.openCompany });
  const lockedAdd = i.c.hidden && pipeAddable(c.me, i.c.id);
  const [opening, setOpening] = useState(false);
  const openAndAdd = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const ok = await ui.unlock({ entity: "company", id: i.c.id, field: "identity" }, { from: "crystal" });
      if (ok === false) return;
      await addPipe();
    } finally {
      setOpening(false);
    }
  };
  return { deal, inPipe, lockedAdd, opening, openAndAdd, addPipe, acts };
}

/**
 * The top of the page: the strongest companies, each in one plain row (owner, 2026-12-11): its logo and name, its strength,
 * New when a signal there is new this week, why now in one line with its date in words, and one action, Add to targets.
 * The row buttons are the quiet kind: no lime here (one primary a view, docs/brand.md).
 */
function Strongest({ rows, today, fn, onOpen }: { rows: CRow[]; today: string; fn: string | null; onOpen: (r: CRow) => void }) {
  const top = rows.slice(0, TOP_N);
  return (
    <section className="m-panel m-tabbed cb-top" aria-labelledby="cb-top-h">
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab">Your strongest companies right now</p>
          <h2 className="m-h3" id="cb-top-h" style={{ marginTop: 8 }}>
            {topLine(fn)}
          </h2>
          <HowThis>{STRENGTH_LEGEND}</HowThis>
        </div>
      </div>
      <ul className="cb-top-l">
        {top.map((r) => (
          <TopRow key={r.row.id} r={r} today={today} onOpen={() => onOpen(r)} />
        ))}
      </ul>
      {rows.length > TOP_N && (
        <p className="m-small cb-top-more">
          The first {TOP_N} of {rows.length}. Every company is in the list below.
        </p>
      )}
    </section>
  );
}

function TopRow({ r, today, onOpen }: { r: CRow; today: string; onOpen: () => void }) {
  const { row, i } = r;
  const sigs: RadarSigView[] = row.sigs?.length ? row.sigs : row.lines.map((line, k) => ({ kind: row.kinds[k] ?? row.kinds[0], line }));
  const lead = leadSig(sigs, today);
  const st = strengthOf(row, today);
  const name = row.name ?? coTitle(i);
  const { deal, inPipe, lockedAdd, opening, openAndAdd, addPipe, acts } = usePipeAdd(i);
  return (
    <li className="cb-top-r" data-top-row={row.id} data-new={r.fresh || undefined}>
      <CoLink id={i.c.id} label={row.name ? `Open ${row.name}` : "Open this company"}>
        <CoLogo i={i} s={44} name={row.name} />
      </CoLink>
      <div className="cb-top-b">
        <span className="cb-top-h">
          <button type="button" className="cb-top-name" onClick={onOpen}>
            {name}
          </button>
          <span className={`cbs cbs-st cbs-${st.word.toLowerCase()}`} title={strengthHelp(st)} data-sig-chip={st.word}>
            <span className="cbs-b">{st.word}</span>
          </span>
          {r.fresh && (
            <span className="cb-new" data-new-tag>
              New
            </span>
          )}
        </span>
        <span className="cb-top-why">{lead ? whyLine(lead, today) : GROUP_WORD[r.group]}</span>
      </div>
      <div className="cb-top-act">
        {i.c.hidden && !lockedAdd && !inPipe ? (
          // Locked, and nothing opens free today: Open says what it costs (Crystal Ball's own open, CrystalOpen).
          <button type="button" className="m-btn m-btn-secondary" data-co-act="open" onClick={onOpen}>
            {CO_ACT_WORDS.open}
          </button>
        ) : inPipe ? (
          <span className="m-btn m-btn-done" data-in-pipe data-co-act="pipeline">
            <Ic n="check" />
            {dealWord(deal)}
          </span>
        ) : (
          <button type="button" className="m-btn m-btn-secondary" data-co-act="pipeline" disabled={opening || acts.busy === i.c.id} onClick={() => void (i.c.hidden ? openAndAdd() : addPipe())}>
            <Ic n="plus" />
            {CO_ACT_WORDS.pipeline}
          </button>
        )}
      </div>
    </li>
  );
}

function OppRow({ r, fn, today, open, onWhy, onExplore, onWatch }: { r: CRow; fn: string | null; today: string; open: boolean; onWhy: () => void; onExplore: () => void; onWatch: () => void }) {
  const c = useApp();
  const { row, i } = r;
  const sigs: RadarSigView[] = row.sigs?.length ? row.sigs : row.lines.map((line, k) => ({ kind: row.kinds[k] ?? row.kinds[0], line }));
  const fit = fit7(i, c.me);
  const name = row.name ?? coTitle(i);
  const following = i.c.following;
  const [sheet, setSheet] = useState<"draft" | "refer" | null>(null);
  const first = sigs[0];
  // Who leads the member's function there, as the read says it: a leadership gap is claimed only after a real check.
  const lead = useMemo(() => leaderOfRec(i.c, fn), [i.c, fn]);
  const gapAsk = row.kinds[0] === "gap" && !i.c.hidden && gapWords(lead, fn).ask;
  const ui = useUi();
  // Free: Explore on today's first move opens it free, so its button says so (CrystalOpen's words).
  const cb = i.c.hidden && !row.name ? crystalButton(c.me, undefined, row.id) : null;
  const go = cb?.kind === "crystal" && c.me.crystal === "one" ? cb.label : CO_ACT_WORDS.open;
  // Who the member can reach there: people they know first, else who decides, by name only where the member sees it.
  const known = useKnown().known;
  const mine = (known?.people ?? []).filter((p) => p.company === i.c.id && !p.away).slice(0, 2);
  const { deal, inPipe, lockedAdd, opening, openAndAdd, addPipe, acts } = usePipeAdd(i);
  const dec = i.c.hidden || mine.length ? null : i.people.find((x) => x.p.cells.name?.s === "value" && /decision maker|hiring/i.test(x.p.cells.relationship?.s === "value" ? x.p.cells.relationship.v : "")) ?? null;
  // The way in, by the one decision Home, the table view and the company page share (lib/wayIn.ts): someone they know, then a
  // fractional who works there now, who decides, then one who held a seat there (named only where the record shows the name).
  const holders = i.c.hidden ? [] : i.engs.filter((e) => !e.yours && e.cells.operator?.s === "value" && shown(e.cells.status) !== "Open role");
  const holder = holders.find(seatIsCurrent) ?? holders[0] ?? null;
  const record = useRecord(i.c.hidden ? null : i.c.id);
  const wayKind = wayInKind({ know: mine.length > 0, buyer: !!dec, holder: !!holder, thereNow: !!holder && seatIsCurrent(holder) });
  return (
    <div className={`op${open ? " open" : ""}${r.fresh ? " fresh" : ""}`} data-card={row.id}>
      {/* The whole card opens the record (owner beta 2026-12-03: "I click it, it does nothing"): the name's button stretches
          over the card (crystal.css .op-hit::after), so a click anywhere on it that isn't another control opens the record,
          and the keyboard reaches it as the one button with the company's name. */}
      <div className="op-main">
        <button type="button" className="m-co op-hit" onClick={onExplore} data-card-open aria-label={`Open ${name}: ${oppTitle(row, fn, lead)}`}>
          <CoLogo i={i} s={48} name={row.name} />
          <div>
            <span className="m-name">
              <span>{name}</span>
            </span>
            <small>{i.c.hidden && !row.name ? coFacts(i) || coLine(i) : coLine(i)}</small>
          </div>
        </button>
        <div className="op-opp">
          <b data-gap-state={row.kinds[0] === "gap" ? (lead?.state ?? "unchecked") : undefined}>{oppTitle(row, fn, lead)}</b>
          <span>{sigLine(sigShown(first, fn, lead), first.kind === "gap" && lead?.state !== "none" ? "" : sigWhen(first, today))}</span>
          {gapAsk && fn && (
            // The one-tap check: who leads it settles "not checked yet" and earns a credit (the read's own ask).
            <button type="button" className="m-link op-ask" data-who-leads onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
              {whoLeadsAsk(fn)}
            </button>
          )}
          {wayKind === "holder" && holder?.cells.operator?.s === "value" && (
            <span className="op-who" data-way-kind="holder">
              {holder && seatIsCurrent(holder) ? "Works there now" : "Held a seat there"}
              <Av name={String(holder.cells.operator.v)} s={24} pic={holder.holderPic} />
              {String(holder.cells.operator.v).split(" ")[0]}
            </span>
          )}
          {(mine.length > 0 || dec) && (
            <span className="op-who" data-way-kind={mine.length ? "know" : "buyer"}>
              {mine.length ? "You know" : "Decision maker"}
              {mine.map((p) => (
                <PersonBtn key={p.key} r={{ companyId: i.c.id, knownKey: p.key, recordId: p.record, label: p.name, named: true }}>
                  <Av name={p.name} s={24} />
                  {p.name.split(" ")[0]}
                </PersonBtn>
              ))}
              {dec && dec.p.cells.name?.s === "value" && (
                <PersonBtn r={{ companyId: i.c.id, recordId: dec.p.id, label: dec.p.cells.name.v, named: true }}>
                  <Av name={dec.p.cells.name.v} s={24} />
                  {dec.p.cells.name.v}
                </PersonBtn>
              )}
            </span>
          )}
        </div>
        <div className="op-sig">
          <Strength row={row} today={today} />
          <KindChip group={r.group} />
          {row.proof ? (
            // The member's closest ready case study fits here (lib/evidence/closest.ts): a modest lift in the order, said why under Why it matters.
            <Chip kind="forest" sm icon="check" title={`${row.proof.line}.`}>
              {row.proof.label === "Same" ? "Your proof fits" : "Your proof is close"}
            </Chip>
          ) : null}
          {r.move ? (
            // The top of Crystal Ball is Today's moves, in the same order (lib/moves.ts crystalList).
            <Chip kind="gold" sm dot>
              {`Today's move ${r.move}`}
            </Chip>
          ) : null}
        </div>
        <FitRing fit={fit} />
        <div className="op-acts">
          <button type="button" className="m-btn m-btn-primary m-btn-sm" data-co-act="open" onClick={onExplore} title={go !== CO_ACT_WORDS.open ? "Your first move today opens free, with all but rates, emails and phones." : undefined}>
            {go}
          </button>
          {/* In the pipeline already: said where the add would be. Adding is in the three-dot menu (one main button per row). */}
          {!i.c.hidden && inPipe && (
            <span className="m-btn m-btn-done m-btn-sm" data-in-pipe data-co-act="pipeline">
              <Ic n="check" />
              {dealWord(deal)}
            </span>
          )}
          {/* One main button per row: Draft a note, Refer it and Watch open from the three-dot menu. */}
          {!i.c.hidden && (
            <span data-co-act="draft">
              {sheet === "draft" && <NextStepSheet id={i.c.id} rec={record} onClose={() => setSheet(null)} />}
            </span>
          )}
          {!i.c.hidden && (
            <span data-co-act="refer">
              <PassButton company={i.c.id} from="crystal" open={sheet === "refer"} onClose={() => setSheet(null)} />
            </span>
          )}
          <RowMenu
            label={`More for ${name}`}
            title={name}
            items={[
              ...(lockedAdd
                ? [{ icon: "plus" as const, label: CO_ACT_WORDS.pipeline, sub: "Opens it free, then adds it", disabled: opening, onClick: () => void openAndAdd() }]
                : !i.c.hidden && !inPipe
                  ? [{ icon: "plus" as const, label: CO_ACT_WORDS.pipeline, sub: "In as a target", disabled: acts.busy === i.c.id, onClick: () => void addPipe() }]
                  : []),
              ...(!i.c.hidden
                ? [
                    { icon: "send" as const, label: stepWords(record, deal) ?? CO_ACT_WORDS.draft, sub: pastTarget(deal) ? dealWord(deal) : "In your voice, sent only by you", onClick: () => setSheet("draft") },
                    { icon: "team" as const, label: "Refer it to a fractional", sub: "Not your fit?", onClick: () => setSheet("refer") },
                  ]
                : []),
              { icon: following ? ("check" as const) : ("eye" as const), label: following ? "Watching" : "Watch", sub: following ? "Stop watching it" : "Tell me when it moves", onClick: onWatch },
            ]}
          />
          <button type="button" className="m-iconbtn sm plain wm" onClick={onWhy} aria-expanded={open} aria-label="Why it matters" title="Why it matters">
            <Ic n="down" />
          </button>
        </div>
      </div>
      {open && (
        <div className="op-why">
          <div>
            <p className="m-eyebrow">What Merlin sees</p>
            <ul className="sigs">
              {sigs.map((g, k) => {
                const fresh = sigIsNew(g, today);
                const { what, more } = sigParts(sigShown(g, fn, lead));
                return (
                  <li key={k} className={fresh ? "new" : ""}>
                    <i />
                    <span>
                      <b>{what}</b>
                      {more && <small className="sig-more">{more}</small>}
                      <small>{[kindLabel(g.kind, fn, lead), sigWhen(g, today) || null].filter(Boolean).join(" · ")}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <p className="m-eyebrow">Why it matters</p>
            <p className="op-wt">{sigs.map((g) => g.whyNow).find(Boolean) ?? row.notes?.[0] ?? "Signals like these usually come before a fractional role is posted."}</p>
            {row.proof ? (
              <p className="op-wt op-proof" data-proof-fit={row.proof.label}>
                {row.proof.line}.
              </p>
            ) : null}
            <details>
              <summary>
                <Ic n="right" />
                How Merlin found this
              </summary>
              <p className="m-small">{sourcesLine(sigs)} Merlin never guesses when they hire, and shows no odds.</p>
            </details>
          </div>
          <figure className="spark fitfig">
            <figcaption>
              <span className="m-small">{fit.client ? "Your client" : FITS_IDEAL}</span>
              <b>{fit.client ? fit.client.words : fitCountWhy(fit)}</b>
            </figcaption>
            {!fit.client && fit.of > 0 && <Traits n={fit.n} of={fit.of} />}
            <ul className="fitlist">
              {fit.traits.map((t) => (
                <li key={t.key} className={t.on ? "on" : t.unknown ? "none" : ""}>
                  <Ic n={t.on ? "check" : t.unknown ? "plus" : "x"} />
                  {t.label}
                  {t.unknown ? ` · Not on file. ${NOT_IN_FIT}` : ""}
                </li>
              ))}
            </ul>
            <span className="m-small fitlist-h">Buying signals</span>
            <ul className="fitlist">
              {fit.signals.map((t) => (
                <li key={t.key} className={t.on ? "on" : ""}>
                  <Ic n={t.on ? "check" : "x"} />
                  {t.label}
                </li>
              ))}
            </ul>
          </figure>
        </div>
      )}
    </div>
  );
}

/** "Strong", "Building" or "Early", with why (how many signals, the newest one's day), as a chip. */
function Strength({ row, today, plain }: { row: RadarRow; today: string; /** Inside another button (the timeline's list): a chip that says it in its title, not a control. */ plain?: boolean }) {
  const st = strengthOf(row, today);
  const help = `${strengthHelp(st)}${st.reason ? ` Here: ${st.reason}.` : ""}`;
  if (plain)
    return (
      <span className={`cbs cbs-st cbs-${st.word.toLowerCase()}`} title={help} data-sig-chip={st.word}>
        <span className="cbs-b">{st.word}</span>
      </span>
    );
  return (
    <span className={`cb-st ${st.word.toLowerCase()}`}>
      <SigTag cls={`cbs-st cbs-${st.word.toLowerCase()}`} word={st.word} help={`${strengthHelp(st)}${st.reason ? ` Here: ${st.reason}.` : ""}`} />
      {st.reason && <small>{st.reason}</small>}
    </span>
  );
}

/** The kind of signal as a colored chip, with what it means. */
function KindChip({ group }: { group: TuneGroup }) {
  return <SigTag cls={`cbs-kind cbs-${GROUP_TONE[group]}`} word={GROUP_WORD[group]} help={GROUP_HELP[group]} dot />;
}

/**
 * A signal chip that explains itself: pointing at it, focusing it (Tab) or tapping it shows its one sentence, and a
 * screen reader reads the sentence with the word. It sits above the card's own click, so tapping it never opens the record.
 */
function SigTag({ cls, word, help, dot }: { cls: string; word: string; help: string; dot?: boolean }) {
  const [on, setOn] = useState(false);
  const id = `cbs-${useId()}`;
  return (
    <span className={`cbs ${cls}${on ? " on" : ""}`} data-sig-chip={word}>
      <button type="button" className="cbs-b" aria-describedby={id} aria-pressed={on} onClick={(e) => (e.stopPropagation(), setOn((x) => !x))} onBlur={() => setOn(false)}>
        {dot && <i aria-hidden="true" />}
        {word}
      </button>
      <span role="tooltip" id={id} className="cbs-tip" data-sig-help>
        {help}
      </span>
    </span>
  );
}

/** What each signal and each strength means, with its color: the key to every chip on the page. */
function SignalKey({ groups }: { groups: TuneGroup[] }) {
  return (
    <details className="cbs-key" data-signal-key>
      <summary>
        <Ic n="info" />
        What the signals mean
      </summary>
      <div className="cbs-key-b">
        <ul>
          {STRENGTHS.map((w: StrengthWord) => (
            <li key={w}>
              <span className={`cbs cbs-st cbs-${w.toLowerCase()}`}>
                <span className="cbs-b">{w}</span>
              </span>
              <span>{STRENGTH_HELP[w].replace(/^\w+: /, "")}</span>
            </li>
          ))}
        </ul>
        <ul>
          {(groups.length ? groups : TUNE_GROUPS.map((g) => g.key)).map((g) => (
            <li key={g}>
              <span className={`cbs cbs-kind cbs-${GROUP_TONE[g]}`}>
                <span className="cbs-b">
                  <i aria-hidden="true" />
                  {GROUP_WORD[g]}
                </span>
              </span>
              <span>{GROUP_HELP[g]}</span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

/** The top section's purpose in one plain sentence. */
const topLine = (fn: string | null) => `These show the most signs of needing a fractional${fn && fn !== "Other" && fn !== "Executive" ? ` ${fn} leader` : ""} soon`;

/**
 * Under a short list, what Crystal Ball watches for the member, kind by kind, with how many companies in All each has
 * now: the page uses its width to say what will show up here, rather than leave it blank (owner, 2026-12-01).
 */
function Watching({ rows, fn, any, onProfile, onKind }: { rows: CRow[]; fn: string | null; any: boolean; onProfile: () => void; onKind: (k: TuneGroup) => void }) {
  return (
    <section className="m-panel m-tabbed cb-watch" aria-labelledby="cb-watch-h">
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab">What Merlin watches for you</p>
          <h2 className="m-h3" id="cb-watch-h" style={{ marginTop: 8 }}>
            Checked every day
          </h2>
          <p className="m-sub">{`${any ? "Any company" : "Companies that fit your ideal client"}, for these signs.`}</p>
        </div>
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onProfile}>
          <Ic n="sliders" />
          {any ? "Set your ideal client" : "Change your ideal client"}
        </button>
      </div>
      <ul className="cb-watch-l">
        {TUNE_GROUPS.map((g) => {
          const n = rows.filter((r) => r.group === g.key).length;
          return (
            <li key={g.key}>
              <button type="button" disabled={!n} onClick={() => onKind(g.key)}>
                <b>{GROUP_WORD[g.key]}</b>
                <span>{g.label}.</span>
                <small>{n ? `${plural(n, "company", "companies")} now` : "None right now"}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
