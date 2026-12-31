"use client";

import { decidesFor, sizeOnFile } from "@/lib/decidesTitle";
import { localDay } from "@/lib/localDay";
import { PageShell } from "./frames";

/**
 * Crystal Ball in the new design (find-design/v5 flagship): the editorial top with the count, the
 * new ones and the ideal client; tabs by the kind of signal; and one row a company, once (owner, Dec 22, 2026: the
 * strongest list on top said the same companies twice), strongest first, with Add to pipeline and the opening its strongest signal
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
import { Count } from "../loadState";
import { BallArt } from "../ball";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useMore, usePlace, usePlaceOf, usePlaceSet } from "../../ui/place";
import { crystalView, onCrystalView, setCrystalView, type CrystalView } from "./crystalView";
import { useLookCount } from "./lookCount";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { NO_SIGNALS_TODAY, RADAR_RANGES, freeCapWords, RANGE_RULE, STRENGTH_LEGEND, sigIsNew, type RadarRange, type RadarRow, type RadarSigView } from "@/lib/radar/types";
import { TUNE_GROUPS, tuneGroupOf, type TuneGroup } from "@/lib/radar/tune";
import { takeOpenedActNow, openedLook, useApp } from "../shell/pages";
import { useCrystalClick } from "../CrystalOpen";
import { UnlockCoButton } from "./UnlockCoButton";
import { kindLabel, sigLine, sigParts, sigShown, sigWhen, sourcesLine, strengthOf, todayOnly } from "../crystal/crystalModel";
import { gapWords, leaderOfRec, whoLeadsAsk } from "@/lib/read/leaderStatus";
import { crystalButton, firstMoveHere, pipeAddable } from "../todayModel";
import { useUi } from "../ui";
import { noPostingHere, shown, type CoInfo } from "../model";
import { wayInKind } from "@/lib/wayIn";
import { seatGoing, seatRanksNow } from "@/lib/seatNow";
import { useUi3Head } from "./head";
import { pipeAddedToast, useCoActs } from "./data";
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
import { reasonFor } from "./reasonFor";
import { useRecord } from "./recordStore";
import { useKnown } from "../network/usePaths";
import { GROUP_HELP, GROUP_TONE, GROUP_WORD, STRENGTHS, STRENGTH_HELP, strengthHelp, type Strength as StrengthWord } from "./signalWords";
import { HistoryCards } from "../history/History";
import { HiringNow } from "../hiring/HiringNow";
import { Crystal5, Tabs5 } from "./look5/Crystal5";
import "./crystal.css";

const Lookalikes = onDemand((loading) => dynamic(() => import("./Lookalikes").then((m) => m.Ui3Lookalikes), { ssr: false, loading }), { wait: () => <Wait line="Loading lookalikes" shape="cards" what="Lookalikes" /> });
const Looking = onDemand((loading) => dynamic(() => import("./Looking").then((m) => m.Looking), { ssr: false, loading }), { wait: () => <Wait line="Loading your visitors" shape="cards" what="Your visitors" /> });
const Look2 = onDemand((loading) => dynamic(() => import("./look2/Look2").then((m) => m.Look2), { ssr: false, loading }), { wait: () => <Wait line="Loading your visitors" shape="cards" what="Your visitors" /> });
const Legacy = onDemand((loading) => dynamic(() => import("../crystal/CrystalBall").then((m) => m.CrystalBallPage), { ssr: false, loading }), { wait: () => <Wait line="Reading your Crystal Ball" shape="list" /> });

/** Each tab in a sentence, for its tooltip: what puts a company under it, and why it matters (signalWords.ts). */
const GROUP_TIP: Record<TuneGroup, string> = Object.fromEntries(TUNE_GROUPS.map((g) => [g.key, GROUP_HELP[g.key]])) as Record<TuneGroup, string>;
/** Cards drawn at first, and added by each Show more (owner audit 2026-12-03: 167 cards at once made a 210,000 character page). */
export const CB_PAGE = 20;

export interface CRow {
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
  const [table, flip] = usePlace<boolean>("cb.table", false);
  const cview0 = usePlaceOf<CrystalView>("cb.view", "signals", { get: crystalView, set: setCrystalView, on: onCrystalView });
  const cview = cview0 === "looking" && !c.me.visitors ? "signals" : cview0;
  // The app opened from a Slack post about a company looking (?p=radar&look=…).
  const look = useMemo(() => (c.me.visitors ? openedLook() : null), [c.me.visitors]);
  useEffect(() => void (look && setCrystalView("looking")), [look]);
  const likeCrumbs = [{ label: "Crystal Ball", href: "#", go: () => setCrystalView("signals") }];
  useUi3Head(cview !== "signals" ? likeCrumbs : [], cview === "looking" ? "Visitors" : cview === "lookalikes" ? "Lookalikes" : table ? "Crystal Ball · Table and tuning" : "Crystal Ball");
  useClayBack();

  const today = view?.today ?? localDay();
  // Every company with a signal, open roles included: an open fractional role in the member's function is the strongest
  // signal there is (lib/radar/match.ts ROLE_P), so it counts here and in What Merlin watches, first.
  // Led by Today's moves in the server's order (lib/movesView.ts crystalPage), the order Home's picks have, and labelled from it.
  const moveIds = useMemo(() => view?.todayMoves ?? [], [view?.todayMoves]);
  const feed = useMemo(() => view?.rows ?? [], [view]);
  const all: CRow[] = useMemo(
    () =>
      feed
        .map((row) => ({ row, i: c.byId.get(row.id) }))
        .filter((x): x is { row: RadarRow; i: CoInfo } => !!x.i)
        // New this week: a signal that happened this week (its own day), or, with no day of its own, one Merlin first saw this
        // week (lib/radar/types.ts sigIsNew). One Merlin doesn't know the age of is never new.
        .map(({ row, i }) => ({ row, i, fresh: (row.sigs ?? []).some((g) => g.fresh || sigIsNew(g, today)), group: row.kinds.includes("role") ? "role" : tuneGroupOf(row.kinds[0]), move: moveIds.indexOf(row.id) + 1 })),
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
  // Role posted is every open role on Merlin (owner, Dec 22, 2026: Hiring now is this filter), at Hiring now's own address.
  const atRoles = c.page === "table" && c.table.tab === "hiring";
  const [kind0, setKindRaw] = usePlace<"all" | "new" | "actnow" | TuneGroup>("cb.kind", "all");
  const kind = atRoles ? "role" : kind0;
  const setKind = (k: typeof kind0) => {
    if (k === "role") return c.legacy.homeProps.roles.go();
    setKindRaw(k);
    if (atRoles) c.openPage("radar");
  };
  // An Act now link (the Monday summary's, ?p=radar&actnow=1) opens on Act now, once.
  useEffect(() => {
    if (signals && takeOpenedActNow()) setKind("actnow");
  }, [signals]);
  const [open, setOpen] = usePlaceSet<string>("cb.why");
  const list = rows.filter((r) => kind === "all" || (kind === "new" ? r.fresh : r.group === kind));
  // The first CB_PAGE cards, then CB_PAGE more a tap: a new tab, company or range starts again from the first.
  const [showN, setShowN] = useMore("cb.more", `${kind}|${view?.range ?? ""}`, CB_PAGE);
  const page = list.slice(0, showN);
  const groups = TUNE_GROUPS.filter((g) => g.key !== "role").map((g) => ({ k: g.key, n: rows.filter((r) => r.group === g.key).length })).filter((g) => g.n > 0);
  // Act now is the part of All that passes the member's signal rules: counted from the same companies All lists.
  const inBall = useMemo(() => new Set(rows.map((r) => r.row.id)), [rows]);
  const actN = actNowRows(act.data, inBall).length;
  // Hiring in the member's function now, but outside their ideal client: Target companies lists them, Crystal Ball doesn't.
  // Said here, so a short list here never reads as "nobody is hiring" (owner beta, 2026-12-03: 0 here, 19 there).
  // Until the whole table is here this would count low, so it waits for it (the page itself may already be drawn, below).
  const outside = useMemo(() => (c.waiting ? 0 : fn ? c.infos.filter((i) => !inBall.has(i.c.id) && openRole(i, fn)?.mine).length : 0), [c.infos, inBall, fn, c.waiting]);

  const crystalClick = useCrystalClick();
  const explore = useCallback((r: CRow) => void crystalClick(r.row.id, !!r.i.c.hidden && firstMoveHere(c.me, r.move), () => c.openCompany(r.row.id)), [crystalClick, c]);
  const acts = useCoActs();

  const head5 = (on: CrystalView) => <Tabs5 on={on} n={pend || !view || c.waiting ? null : rows.length} looking={!!c.me.visitors} />;
  // Lookalikes: Crystal Ball's second view, with the switch at its top.
  if (cview === "lookalikes") return <Lookalikes onBack={() => setCrystalView("signals")} crumbs={likeCrumbs} head={me.look5 ? head5("lookalikes") : <ViewSwitch on="lookalikes" looking={!!c.me.visitors} />} />;
  if (cview === "looking") return c.me.look2 ? <Look2 open={look} head={me.look5 ? head5("looking") : <ViewSwitch on="looking" looking />} /> : <Looking open={look} head={me.look5 ? head5("looking") : <ViewSwitch on="looking" looking />} />;

  if (table && !me.look5)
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
  if (!atRoles && (!view || (c.waiting && !early)))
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
  const anyCo = !!view?.anyCompany;
  // The chip says what it opens (UX-11): it is the way to the ideal client, not a filter on this list.
  // The list of companies: not under Act now or Role posted, which draw their own.
  const listOn = kind !== "actnow" && !atRoles;
  const icpWords = anyCo ? "Set your ideal client" : "Edit ideal client";
  const icpTitle = `${fn && fn !== "Other" ? `${fn}. ` : ""}Your function and ideal client decide what Crystal Ball watches. Change them in your profile.`;
  const ranges = (view?.ranges ?? []).filter((r) => RADAR_RANGES.some((x) => x.range === r.range));
  // As the owner approved it on Dec 31, 2026 (RN_LOOK5): the best one large, the rest on cards, and the table beside them.
  if (me.look5)
    return (
      <Crystal5
        c={c}
        view={view ?? null}
        pend={pend}
        fn={fn}
        today={today}
        rows={rows}
        list={list}
        shown={page}
        kind={kind}
        setKind={setKind}
        groups={groups}
        newN={newN}
        actN={actN}
        inBall={inBall}
        none={!!todayCut?.none}
        outside={outside}
        ranges={ranges.map((r) => r.range as RadarRange)}
        why={open}
        setWhy={setOpen}
        onExplore={explore}
        onMore={() => setShowN((n) => n + CB_PAGE)}
      />
    );

  return (
    <PageShell template="list">
      <div className="u3-wrap">
        <ViewSwitch on="signals" looking={!!c.me.visitors} />
        <Band
          title="Crystal Ball"
          lede={
            // The owner's line (test-crystal-beta). Any company: the same, one line; the chip beside it sets the ideal client.
            atRoles
              ? "Companies hiring on Merlin now."
              : anyCo
              ? "Any company that may need a fractional soon."
              : "Your ideal clients who may need you soon."
          }
          // The terrace band: a door lit while there are signals.
          terrace={{ lit: rows.length > 0, arches: 4 }}
          // Not over Role posted, which counts its own list: "3 companies" stood over a list of 5 roles, which no day range
          // and no ideal client narrows.
          extra={atRoles ? undefined : (
            <div className="cb-meta">
              <Count n={pend || !view ? null : rows.length} className="m-bignum" />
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
              {ranges.length > 1 && view?.range && (
                <span className="m-seg cb-range" role="group" aria-label="Range" aria-busy={pend || undefined}>
                  {ranges.map((r) => (
                    <button key={r.range} type="button" aria-pressed={(pend ? s.radar.asked : view.range) === r.range} onClick={() => s.setRadarRange(r.range as RadarRange)}>
                      {RADAR_RANGES.find((x) => x.range === r.range)!.label.replace("Last ", "")}
                    </button>
                  ))}
                </span>
              )}
            </div>
          )}
        />

        {!atRoles && !view?.ready ? (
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
            {view?.trialCap && !atRoles && (
              <p className="m-small cb-cap" data-trial-cap>
                {cappedCount(TRIAL_OPENS_DAILY)}
              </p>
            )}
            {view?.total && !atRoles ? (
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
            {outside > 0 && !atRoles && (
              <p className="cb-outside" data-outside>
                <span>
                  <strong>{plural(outside, "more company is", "more companies are")} hiring for {fn} right now</strong>, {anyCo ? "not in this list" : "outside your ideal client"}.
                </span>
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => setKind("role")}>
                  See them
                </button>
              </p>
            )}
            <div className="cb-tabs">
              <div className="m-tabs" role="tablist" aria-label="Kind of signal">
                <Tab on={kind === "all"} n={pend ? null : rows.length} onClick={() => setKind("all")} tip="Every company in your Crystal Ball. The other tabs are parts of this list, except Role posted.">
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
                {/* Last, with no number: it is not a part of All, and its page counts its own list. */}
                <Tab on={kind === "role"} onClick={() => setKind("role")} tip={GROUP_TIP.role}>
                  {GROUP_WORD.role}
                </Tab>
              </div>
              <div className="m-toolbar">
                {kind !== "actnow" && !atRoles && (
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => flip(true)}>
                    <Ic n="sliders" />
                    Table and tuning
                  </button>
                )}
              </div>
            </div>
            {atRoles && <HiringNow embedded />}
            {listOn && rows.length > 0 && <SignalKey groups={groups.map((g) => g.k)} />}
            {/* Which date Today, 7 days and 30 days count on, said once (QA audit DATA-7). */}
            {listOn && rows.length > 0 && view?.range && (
              <p className="m-sub cb-range-rule" data-range-rule>
                {RANGE_RULE}
              </p>
            )}
            {kind === "actnow" && <ActNowPanel inBall={inBall} onSettings={() => setMySignals(true)} />}
            {mySignals && <MySignalsSheet onClose={() => setMySignals(false)} />}

            {listOn && <div className="m-table opps">
              {list.length ? (
                page.map((r) => (
                  <OppRow
                    key={r.row.id}
                    r={r}
                    fn={fn}
                    today={today}
                    open={open.has(r.row.id)}
                    onWhy={() => setOpen((o) => (o.delete(r.row.id) || o.add(r.row.id), o))}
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
            {listOn && list.length > page.length && (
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
            {listOn && <HistoryCards />}
            {listOn && !pend && list.length < 6 && <Watching rows={rows} fn={fn} any={anyCo} onProfile={c.openProfile} onKind={(k) => setKind(k)} />}
          </div>
        )}
      </div>
    </PageShell>
  );
}

/** Crystal Ball's views: the companies showing signals, Lookalikes (companies like a client or any company picked) and, while it is on, Visitors. With RN_CRYSTAL_MENU they stand under
 * Crystal Ball in the menu (Shell.tsx CrystalLines), so here only where the menu is folded to its icons, and on a phone. */
function ViewSwitch({ on, looking }: { on: CrystalView; looking: boolean }) {
  const n = useLookCount(looking);
  const inMenu = !!useApp().me.crystalMenu;
  return (
    <div className={`${looking ? "cb-three" : "m-seg cb-views"}${inMenu ? " cb-inmenu" : ""}`} role="group" aria-label="Crystal Ball view" data-crystal-views>
      <button type="button" aria-pressed={on === "signals"} onClick={() => setCrystalView("signals")}>
        {looking ? null : <Ic n="trend" />}
        Signals
      </button>
      <button type="button" aria-pressed={on === "lookalikes"} onClick={() => setCrystalView("lookalikes")} data-crystal-lookalikes>
        {looking ? null : <Ic n="layers" />}
        Lookalikes
      </button>
      {looking ? (
        <button type="button" aria-pressed={on === "looking"} onClick={() => setCrystalView("looking")} data-crystal-looking>
          Visitors
          {n ? <span className="cb-n">{n}</span> : null}
        </button>
      ) : null}
    </div>
  );
}

/** `n` null: the count is not known yet (another range on its way), drawn as a skeleton, never the last range's number. */
function Tab({ on, n, onClick, children, tip }: { on: boolean; n?: number | null; onClick: () => void; children: ReactNode; tip?: string }) {
  return (
    <button type="button" className="m-tab" role="tab" aria-selected={on} onClick={onClick} title={tip}>
      {children} {n === undefined ? null : <Count n={n} className="m-tc" />}
    </button>
  );
}

/**
 * Add to pipeline from a row (the one verb, on every surface, coActs.ts): a company the member can see goes in; a locked one
 * that opens free for the member (the trial below its cap, Free's first move today) opens, then goes in, in one tap (Getting
 * started's Pick your first target step, journey.ts: "Explore a company you have a warm way into and move it to your pipeline").
 */
export function usePipeAdd(i: CoInfo, mayOpen: boolean) {
  const c = useApp();
  const inPipe = useTargetIds().has(i.c.id);
  const deal = useDeal(i.c.id);
  const acts = useCoActs();
  const toast = useToast();
  const ui = useUi();
  const addPipe = async () => pipeAddedToast(toast, await acts.addPipe(i.c.id), { id: i.c.id, openCompany: c.openCompany });
  const lockedAdd = i.c.hidden && mayOpen && pipeAddable(c.me, i.c.id);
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
  // The one why now (lib/company/record.ts), the sentence and the day Home and the company page say.
  const reason = useMemo(() => reasonFor(i, row, c.me, today), [i, row, c.me, today]);
  const gapAsk = row.kinds[0] === "gap" && !i.c.hidden && gapWords(lead, fn).ask;
  const ui = useUi();
  // Free: Explore on today's first move opens it free, so its button says so (CrystalOpen's words).
  const mayOpen = firstMoveHere(c.me, r.move);
  const cb = mayOpen && i.c.hidden && !row.name ? crystalButton(c.me, undefined, row.id) : null;
  const go = cb?.kind === "crystal" && c.me.crystal === "one" ? (c.me.home4 ? "Unlock free" : cb.label) : CO_ACT_WORDS.open;
  // With the new Home a locked company's button is Home's: Unlock, the coin and the price.
  const pay = !!c.me.home4 && i.c.hidden && !row.name && go === CO_ACT_WORDS.open;
  // Who the member can reach there: people they know first, else who decides, by name only where the member sees it.
  const known = useKnown().known;
  const mine = (known?.people ?? []).filter((p) => p.company === i.c.id && !p.away).slice(0, 2);
  const { deal, inPipe, lockedAdd, opening, openAndAdd, addPipe, acts } = usePipeAdd(i, mayOpen);
  const dec = i.c.hidden || mine.length ? null : i.people.find((x) => x.p.cells.name?.s === "value" && /decision maker|hiring/i.test(x.p.cells.relationship?.s === "value" ? x.p.cells.relationship.v : "") && decidesFor(x.p, c.me.function, i.c.name, sizeOnFile(i.c))) ?? null;
  // The way in, by the one decision Home, the table view and the company page share (lib/wayIn.ts): someone they know, then a
  // fractional who works there now, who decides, then one who held a seat there (named only where the record shows the name).
  const holders = i.c.hidden ? [] : i.engs.filter((e) => !e.yours && e.cells.operator?.s === "value" && shown(e.cells.status) !== "Open role");
  const holder = holders.find(seatGoing) ?? holders.find(seatRanksNow) ?? holders[0] ?? null;
  const record = useRecord(i.c.hidden ? null : i.c.id);
  const wayKind = wayInKind({ know: mine.length > 0, buyer: !!dec, holder: !!holder, thereNow: !!holder && seatRanksNow(holder) });
  return (
    <div className={`op${open ? " open" : ""}${r.fresh ? " fresh" : ""}`} data-card={row.id}>
      {/* The whole card opens the record (owner beta 2026-12-03: "I click it, it does nothing"): the name's button stretches
          over the card (crystal.css .op-hit::after), so a click anywhere on it that isn't another control opens the record,
          and the keyboard reaches it as the one button with the company's name. */}
      <div className={`op-main${go !== CO_ACT_WORDS.open || pay ? " op-free" : ""}`}>
        <button type="button" className="m-co op-hit" onClick={onExplore} data-card-open aria-label={`Open ${name}: ${oppTitle(row, fn, lead)}`}>
          <CoLogo i={i} s={48} name={row.name} />
          <div>
            <span className="m-name">
              <span>{name}</span>
              {r.fresh && (
                <span className="cb-new" data-new-tag>
                  New
                </span>
              )}
            </span>
            <small>{i.c.hidden && !row.name ? coFacts(i) || coLine(i) : coLine(i)}</small>
          </div>
        </button>
        <div className="op-opp">
          <b data-gap-state={row.kinds[0] === "gap" ? (lead?.state ?? "unchecked") : undefined}>{reason?.line ?? oppTitle(row, fn, lead)}</b>
          <span data-signal-age>{reason?.signal ?? sigLine(sigShown(first, fn, lead), first.kind === "gap" && lead?.state !== "none" ? "" : sigWhen(first, today))}</span>
          {gapAsk && fn && (
            // The one-tap check: who leads it settles "not checked yet" and earns a credit (the read's own ask).
            <button type="button" className="m-link op-ask" data-who-leads onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
              {whoLeadsAsk(fn)}
            </button>
          )}
          {wayKind === "holder" && holder?.cells.operator?.s === "value" && (
            <span className="op-who" data-way-kind="holder">
              {holder && seatGoing(holder) ? "Works there now" : "Held a seat there"}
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
          {pay ? (
            <UnlockCoButton i={i} coin className="m-btn m-btn-primary m-btn-sm" onOpened={onExplore} />
          ) : (
            <button type="button" className="m-btn m-btn-primary m-btn-sm" data-co-act="open" onClick={onExplore} title={go !== CO_ACT_WORDS.open ? "Your first move today opens free, with all but rates, emails and phones." : undefined}>
              {go}
            </button>
          )}
          {/* Add to pipeline on each company, or that it is one already (the strongest list's own button, on the one list now). */}
          {!i.c.hidden && inPipe ? (
            <span className="m-btn m-btn-done m-btn-sm" data-in-pipe data-co-act="pipeline">
              <Ic n="check" />
              {dealWord(deal)}
            </span>
          ) : !i.c.hidden || lockedAdd ? (
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-co-act="pipeline" disabled={opening || acts.busy === i.c.id} title={lockedAdd ? "Opens it free, then adds it" : undefined} onClick={() => void (i.c.hidden ? openAndAdd() : addPipe())}>
              <Ic n="plus" />
              {CO_ACT_WORDS.pipeline}
            </button>
          ) : null}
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
      {open && <WhyPanel row={row} i={i} fn={fn} today={today} />}
    </div>
  );
}

/** Why it matters: every signal with its day, why now, where Merlin found it, and how the company fits. */
export function WhyPanel({ row, i, fn, today }: { row: RadarRow; i: CoInfo; fn: string | null; today: string }) {
  const { me } = useApp();
  const sigs: RadarSigView[] = row.sigs?.length ? row.sigs : row.lines.map((line, k) => ({ kind: row.kinds[k] ?? row.kinds[0], line }));
  const fit = fit7(i, me);
  const lead = useMemo(() => leaderOfRec(i.c, fn), [i.c, fn]);
  return (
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
          <p className="m-small">{sourcesLine(sigs, noPostingHere(i))} Merlin never guesses when they hire, and shows no odds.</p>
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
  );
}

/** "Strong", "Building" or "Early", with why (how many signals, the newest one's day), as a chip. */
export function Strength({ row, today, plain }: { row: RadarRow; today: string; /** Inside another button (the timeline's list): a chip that says it in its title, not a control. */ plain?: boolean }) {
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
export function KindChip({ group }: { group: TuneGroup }) {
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
        <span className="cbs-key-l">{STRENGTH_LEGEND}</span>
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
