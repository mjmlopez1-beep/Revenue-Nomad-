"use client";

import { PageShell } from "./frames";

/**
 * Crystal Ball in the new design (find-design/v5 flagship): the editorial top with the count, the
 * new ones and the ideal client; Demand over six months (each company's dated signals on one lane,
 * gold when this week; hover a dot for what it was and when, click a lane to show only that
 * company); tabs by the kind of signal; and one row a company with the opening its strongest signal
 * points at, how it fits the member's practice (and the buying signals, apart), Explore (Crystal Ball's own open: free on Trial and Pro, one a
 * day on Free, else the record with its price), Watch (follow) and Why it matters (every signal,
 * dated, why now, where Merlin found it, and how it fits).
 *
 * Everything else Crystal Ball does today (the ranges' table with its columns, picking rows, What
 * counts most, Not for me, delivery) is one click away in "Table and tuning": today's page, in the shell.
 */
import { HowThis } from "../HowThis";
import { Count } from "../loadState";
import { BallArt } from "../ball";
import { useSkinArt } from "./skinArt";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { NO_SIGNALS_TODAY, RADAR_RANGES, RANGE_RULE, STRENGTH_LEGEND, type RadarRange, type RadarRow, type RadarSigView } from "@/lib/radar/types";
import { TUNE_GROUPS, tuneGroupOf, type TuneGroup } from "@/lib/radar/tune";
import { takeOpenedActNow, useApp } from "../shell/pages";
import { useCrystalClick } from "../CrystalOpen";
import { DATE_NOT_ON_FILE, dateWords, kindLabel, laneMarks, latestAt, sigLine, sigParts, sigWhen, sourcesLine, stillWords, strengthOf, todayOnly } from "../crystal/crystalModel";
import { crystalButton, pipeAddable } from "../todayModel";
import { useUi } from "../ui";
import { shown, type CoInfo } from "../model";
import { wayInKind } from "@/lib/wayIn";
import { useUi3Head } from "./head";
import { goTargets, pipeAddedToast, useCoActs } from "./data";
import { useTargetIds } from "../pipelineStore";
import { useToast } from "../../ui/shared";
import { Ic } from "./icons";
import { Av, Band, Chip, CoLogo, FitRing, RowMenu, Traits, Wait } from "./parts";
import { isNoLogo, logoFailed, logoSrc } from "../../ui/shared";
import { FITS_IDEAL, NOT_IN_FIT, coFacts, coLine, coTitle, fit7, fitCountWhy, openRole, plural } from "./model";
import { oppTitle } from "./Home";
import { ActNowPanel, MySignalsSheet, actNowRows, loadActNow, useActNow } from "./ActNow";
import { TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { cappedCount } from "@/lib/priceWords";
import { DraftBtn, PersonBtn, useClayBack } from "./PersonCard";
import { PassButton } from "../PeerSheets";
import { CO_ACT_WORDS, IN_PIPELINE } from "./coActs";
import { useKnown } from "../network/usePaths";
import { GROUP_HELP, GROUP_TONE, GROUP_WORD, STRENGTHS, STRENGTH_HELP, type Strength as StrengthWord } from "./signalWords";
import "./crystal.css";

const Legacy = dynamic(() => import("../crystal/CrystalBall").then((m) => m.CrystalBallPage), { ssr: false, loading: () => <Wait line="Reading your Crystal Ball" shape="list" /> });

/** Each tab in a sentence, for its tooltip: what puts a company under it, and why it matters (signalWords.ts). */
const GROUP_TIP: Record<TuneGroup, string> = Object.fromEntries(TUNE_GROUPS.map((g) => [g.key, GROUP_HELP[g.key]])) as Record<TuneGroup, string>;
const DAY = 86_400_000;
/** Cards drawn at first, and added by each Show more (owner audit 2026-12-03: 167 cards at once made a 210,000 character page). */
export const CB_PAGE = 20;
const dayMs = (d: string) => Date.parse(`${d}T12:00:00Z`);
let tableMode = false;

interface CRow {
  row: RadarRow;
  i: CoInfo;
  fresh: boolean;
  group: TuneGroup;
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
  useUi3Head([], table ? "Crystal Ball · Table and tuning" : "Crystal Ball");
  useClayBack();
  const flip = (on: boolean) => ((tableMode = on), setTable(on));

  const today = view?.today ?? new Date().toISOString().slice(0, 10);
  // Every company with a signal, open roles included: an open fractional role in the member's function is the strongest
  // signal there is (lib/radar/match.ts ROLE_P), so it counts here and in What Merlin watches, first.
  const feed = useMemo(() => view?.rows ?? [], [view]);
  const all: CRow[] = useMemo(
    () =>
      feed
        .map((row) => ({ row, i: c.byId.get(row.id) }))
        .filter((x): x is { row: RadarRow; i: CoInfo } => !!x.i)
        // New this week: the signal HAPPENED this week (its own day), not the day Merlin noticed it.
        .map(({ row, i }) => {
          const at = latestAt(row.sigs ?? []);
          return { row, i, fresh: !!at && dayMs(today) - dayMs(at) < 7 * DAY && dayMs(at) <= dayMs(today), group: row.kinds.includes("role") ? "role" : tuneGroupOf(row.kinds[0]) };
        }),
    [feed, c.byId, today],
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
  const [only, setOnly] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const list = rows.filter((r) => (!only || r.row.id === only) && (kind === "all" || (kind === "new" ? r.fresh : r.group === kind)));
  // The first CB_PAGE cards, then CB_PAGE more a tap: a new tab, company or range starts again from the first.
  const [showN, setShowN] = useState(CB_PAGE);
  useEffect(() => setShowN(CB_PAGE), [kind, only, view?.range]);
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
        <Band
          title="Crystal Ball"
          lede={
            anyCo
              ? "Any company, ranked by its signals: where they show it may be planning or ready for its next fractional hire. Set your ideal client to see the ones that fit you."
              : "Companies that fit your ideal client profile, where signals show they may be planning or ready for their next fractional hire."
          }
          // The terrace band (RN_SKIN): a door lit while there are signals.
          terrace={{ lit: rows.length > 0, arches: 4 }}
          extra={
            <div className="cb-meta">
              {pend ? <Count n={null} className="m-bignum" /> : <span className="m-bignum">{rows.length}</span>}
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
                  See them in Target Companies
                </button>
              </p>
            )}
            {rows.length > 0 && <River rows={rows} today={today} fn={fn} any={anyCo} only={only} setOnly={setOnly} />}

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
                {only && (
                  <button type="button" className="m-chip am" onClick={() => setOnly(null)}>
                    {((x) => x.row.name ?? coTitle(x.i))(rows.find((r) => r.row.id === only)!)} only <Ic n="x" />
                  </button>
                )}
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
                    <button type="button" className="m-btn m-btn-secondary" data-empty-fix onClick={() => (setOnly(null), setKind("all"))}>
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
            {kind !== "actnow" && !pend && list.length < 6 && <Watching rows={rows} fn={fn} any={anyCo} onProfile={c.openProfile} onKind={(k) => setKind(k)} />}
          </div>
        )}
      </div>
    </PageShell>
  );
}

/** `n` null: the count is not known yet (another range on its way), drawn as a skeleton, never the last range's number. */
function Tab({ on, n, onClick, children, tip }: { on: boolean; n: number | null; onClick: () => void; children: ReactNode; tip?: string }) {
  return (
    <button type="button" className="m-tab" role="tab" aria-selected={on} onClick={onClick} title={tip}>
      {children} {n == null ? <Count n={null} className="m-tc" /> : <span className="m-tc">{n}</span>}
    </button>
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
  // Free: Explore on a locked company spends the day's one free open, so the button says so (CrystalOpen's words).
  const cb = i.c.hidden && !row.name ? crystalButton(c.me) : null;
  const go = cb?.kind === "crystal" && c.me.crystal === "one" ? cb.label : CO_ACT_WORDS.open;
  // Who the member can reach there: people they know first, else who decides, by name only where the member sees it.
  const known = useKnown().known;
  const mine = (known?.people ?? []).filter((p) => p.company === i.c.id && !p.away).slice(0, 2);
  // Add to pipeline from the row (the one verb, on every surface): a company the member can see; a locked one opens first.
  const inPipe = useTargetIds().has(i.c.id);
  const acts = useCoActs();
  const toast = useToast();
  const addPipe = async () => pipeAddedToast(toast, await acts.addPipe(i.c.id), { id: i.c.id, openCompany: c.openCompany });
  // Getting started's step 1 is done here (journey.ts: "Crystal Ball lists them. Add one to your pipeline"): a locked company
  // that opens free for the member (the trial below its cap, Free's one a day) opens, then goes in, in one tap.
  const ui = useUi();
  const lockedAdd = i.c.hidden && pipeAddable(c.me);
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
  const dec = i.c.hidden || mine.length ? null : i.people.find((x) => x.p.cells.name?.s === "value" && /decision maker|hiring/i.test(x.p.cells.relationship?.s === "value" ? x.p.cells.relationship.v : "")) ?? null;
  // The way in, by the one decision Home, the table view and the company page share (lib/wayIn.ts): someone they know, then
  // who decides, then the fractional who held a seat there (named only where the record shows the name).
  const holder = i.c.hidden ? null : i.engs.find((e) => !e.yours && e.cells.operator?.s === "value" && shown(e.cells.status) !== "Open role") ?? null;
  const wayKind = wayInKind({ know: mine.length > 0, buyer: !!dec, holder: !!holder });
  const draftRef = dec ? { companyId: i.c.id, recordId: dec.p.id, label: dec.p.cells.name?.s === "value" ? dec.p.cells.name.v : undefined, named: true } : mine[0] ? { companyId: i.c.id, knownKey: mine[0].key, recordId: mine[0].record, label: mine[0].name, named: true } : null;
  return (
    <div className={`op${open ? " open" : ""}${r.fresh ? " fresh" : ""}`} data-card={row.id}>
      {/* The whole card opens the record (owner beta 2026-12-03: "I click it, it does nothing"): the name's button stretches
          over the card (crystal.css .op-hit::after), so a click anywhere on it that isn't another control opens the record,
          and the keyboard reaches it as the one button with the company's name. */}
      <div className="op-main">
        <button type="button" className="m-co op-hit" onClick={onExplore} data-card-open aria-label={`Open ${name}: ${oppTitle(row, fn)}`}>
          <CoLogo i={i} s={48} name={row.name} />
          <div>
            <span className="m-name">
              <span>{name}</span>
            </span>
            <small>{i.c.hidden && !row.name ? coFacts(i) || coLine(i) : coLine(i)}</small>
          </div>
        </button>
        <div className="op-opp">
          <b>{oppTitle(row, fn)}</b>
          <span>{sigLine(first.line, sigWhen(first, today))}</span>
          {wayKind === "holder" && holder?.cells.operator?.s === "value" && (
            <span className="op-who" data-way-kind="holder">
              Held a seat there
              <Av name={String(holder.cells.operator.v)} s={24} />
              {String(holder.cells.operator.v).split(" ")[0]}
            </span>
          )}
          {(mine.length > 0 || dec) && (
            <span className="op-who" data-way-kind={wayKind}>
              {wayKind === "know" ? "You know" : "Decision maker"}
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
        </div>
        <FitRing fit={fit} />
        <div className="op-acts">
          <button type="button" className="m-btn m-btn-primary m-btn-sm" data-co-act="open" onClick={onExplore} title={go !== CO_ACT_WORDS.open ? "Opens this company with everything on it, free. One a day on Free." : undefined}>
            {go}
          </button>
          {/* In the pipeline already: said where the add would be. Adding is in the three-dot menu (one main button per row). */}
          {!i.c.hidden && inPipe && (
            <span className="m-btn m-btn-done m-btn-sm" data-in-pipe data-co-act="pipeline">
              <Ic n="check" />
              {IN_PIPELINE}
            </span>
          )}
          {/* One main button per row: Draft a note, Refer it and Watch open from the three-dot menu. */}
          {!i.c.hidden && (
            <span data-co-act="draft">
              <DraftBtn r={draftRef} open={sheet === "draft"} onClose={() => setSheet(null)} />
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
                    { icon: "send" as const, label: CO_ACT_WORDS.draft, sub: draftRef ? "In your voice, sent only by you" : "Nobody named here yet", disabled: !draftRef, onClick: () => setSheet("draft") },
                    { icon: "team" as const, label: "Refer it to a fractional", sub: "Free for them", onClick: () => setSheet("refer") },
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
                const at = g.at;
                const fresh = !!at && dayMs(today) - dayMs(at) < 7 * DAY;
                const { what, more } = sigParts(g.line);
                return (
                  <li key={k} className={fresh ? "new" : ""}>
                    <i />
                    <span>
                      <b>{what}</b>
                      {more && <small className="sig-more">{more}</small>}
                      <small>{[kindLabel(g.kind, fn), sigWhen(g, today) || null].filter(Boolean).join(" · ")}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <p className="m-eyebrow">Why it matters</p>
            <p className="op-wt">{sigs.map((g) => g.whyNow).find(Boolean) ?? row.notes?.[0] ?? "Signals like these usually come before a fractional role is posted."}</p>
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

/* ---------- Demand over six months ---------- */

const LANES = 8;
/** One row of the timeline's list beside it, and one lane (the brand's split): the same height, so each company lines up. */
/** A lane beside the list: room for the name, two lines of what happened (FUNC-5: it wraps, never cut mid sentence) and when. */
const RV_ROW = 96;
function River({ rows, today, fn, any, only, setOnly }: { rows: CRow[]; today: string; fn: string | null; any: boolean; only: string | null; setOnly: (id: string | null) => void }) {
  const c = useApp();
  // The brand (RN_SKIN, the owner's reference): on a desktop, the companies as a list beside a narrower timeline.
  const skin = useSkinArt();
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; t: string; s: string } | null>(null);
  const lanes = rows.slice(0, LANES);
  // Drawn at the width it has, so its words stay their size on a phone.
  const [BW, setW] = useState(1000);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = () => setW(Math.max(300, Math.round(el.clientWidth) || 1000));
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const phone = BW < 620;
  const split = skin && !phone;
  // Split: the timeline is drawn at its own column's width (1:1), and each lane is exactly one row of the list beside it,
  // so a company's dots sit level with its name (owner beta 2026-12-03: "the formatting's all messed up").
  const tlBox = useRef<HTMLDivElement>(null);
  const [TW, setTW] = useState(0);
  useEffect(() => {
    const el = tlBox.current;
    if (!el) return;
    const on = () => setTW(Math.round(el.clientWidth));
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, [split]);
  const W = split ? Math.max(300, TW || Math.round(BW * 0.5)) : BW;
  const LH = phone ? 44 : split ? RV_ROW : 50;
  const top = 28;
  const H = top + lanes.length * LH + 6;
  const lx = phone ? 46 : split ? 16 : 270;
  const rx = W - 20;
  const span = 182 * DAY;
  const now = dayMs(today);
  const x = (at: string) => lx + ((dayMs(at) - (now - span)) / span) * (rx - lx);
  const months: { m: string; x: number }[] = [];
  for (let k = 5; k >= 0; k--) {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - k);
    const iso = d.toISOString().slice(0, 10);
    const xx = x(iso);
    // Clear of "Now" (anchored at the right edge): a month label never meets it at any width.
    if (xx > lx + 20 && xx < rx - (phone ? 58 : 64)) months.push({ m: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), x: xx });
  }
  const list = (
    <ul className="rv-list" style={split ? ({ "--rv-row": `${RV_ROW}px`, "--rv-top": `${top}px` } as React.CSSProperties) : undefined}>
      {lanes.map((r) => {
        const sigs = (r.row.sigs ?? []).filter((g) => g.at && dayMs(g.at) <= now).sort((a, b) => dayMs(b.at!) - dayMs(a.at!));
        // The newest dated signal, else a state still true (a leadership gap): said as what it is and when Merlin last saw it.
        const last = sigs[0] ?? (r.row.sigs ?? []).find((g) => g.ongoing) ?? null;
        const name = r.row.name ?? coTitle(r.i);
        const hot = !!last?.at && now - dayMs(last.at) < 7 * DAY;
        return (
          <li key={r.row.id} className={`${hot ? "hot" : ""}${only === r.row.id ? " sel" : ""}`}>
            <button type="button" aria-pressed={only === r.row.id} onClick={() => setOnly(only === r.row.id ? null : r.row.id)}>
              <CoLogo i={r.i} s={32} name={r.row.name} />
              <span className="rv-li-b">
                <span className="rv-li-h">
                  <b>{name}</b>
                  <Strength row={r.row} today={today} plain />
                </span>
                <span>{last ? sigParts(last.line).what : GROUP_WORD[r.group]}</span>
                <small>
                  {hot && <i className="rv-live" aria-hidden="true" />}
                  {last ? sigWhen(last, today) : ""}
                </small>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  const show = (e: React.MouseEvent | React.FocusEvent, t: string, s: string) => {
    const b = box.current!.getBoundingClientRect();
    const r = (e.target as Element).getBoundingClientRect();
    setTip({ x: r.left - b.left + r.width / 2, y: r.top - b.top, t, s });
  };
  return (
    <section className="m-panel m-tabbed river" aria-labelledby="rv-h">
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab">Your strongest companies right now</p>
          <h2 className="m-h3" id="rv-h" style={{ marginTop: 8 }}>
            {topLine(fn)}
          </h2>
          <p className="m-sub rv-how">{topSub(any)}</p>
          <HowThis>{STRENGTH_LEGEND} Each dot is a signal, placed on the day it happened.</HowThis>
        </div>
        <ul className="rv-leg">
          <li>
            <i className="new" />
            <span className="rv-live" aria-hidden="true" />
            New this week
          </li>
          <li>
            <i className="old" />
            Earlier signal
          </li>
          <li className="m-ph-hide">
            <span className="m-small">Point at or tap a signal for detail. Tap a company to filter.</span>
          </li>
        </ul>
      </div>
      <div className="rv" ref={box} style={{ position: "relative" }}>
        {phone ? (
          // Phones: a list, not the timeline (owner, 2026-12-01): each company as described, what changed, and when in words.
          list
        ) : (
        <div className={split ? "rv-split" : undefined}>
        {split ? list : null}
        <div ref={tlBox} className="rv-tl">
        <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Signals for each company over six months" style={split ? { width: W, height: H } : undefined}>
          {months.map((m) => (
            <text key={m.m} className="rv-m" x={m.x.toFixed(1)} y="14" textAnchor="middle">
              {m.m}
            </text>
          ))}
          <rect x={(rx - 28).toFixed(1)} y="22" width="40" height={H - 24} rx="12" className="rv-band" />
          <text className="rv-m now" x={rx} y="14" textAnchor="end">
            Now
          </text>
          {lanes.map((r, li) => {
            const y = top + li * LH + LH / 2;
            // Every dated signal inside the six months, at its own day. One from before them is no dot (owner audit
            // 2026-12-03: a Dec 2025 dot sat at the left edge as if it were July): a lane with nothing newer says when it was.
            // A state with no date (a leadership gap) is no dot: the lane reads Still true as of its last check, never a dot at Now.
            // FUNC-5: every signal is a mark (crystalModel.ts laneMarks). A dated one inside the six months is a dot on its
            // day; anything else is one mark at the left edge with words (from before the six months, still true with
            // no date, or no date on file), so a company with signals never has an empty lane.
            const marks = laneMarks(r.row.sigs ?? [], today, 182);
            const sigs = marks.dots;
            const edge = marks.edge;
            const edgeWords = !edge
              ? ""
              : edge.why === "before"
                ? `${kindLabel(edge.sig.kind, null)} in ${new Date(dayMs(edge.sig.at!)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}`
                : edge.why === "ongoing"
                  ? stillWords(edge.sig.checked, today)
                  : `${kindLabel(edge.sig.kind, null)} · ${DATE_NOT_ON_FILE}`;
            const name = r.row.name ?? coTitle(r.i);
            const facts = r.i.c.hidden && !r.row.name ? coFacts(r.i) : "";
            const hot = sigs.some((g) => now - dayMs(g.at!) < 7 * DAY);
            return (
              <g
                key={r.row.id}
                className={`rv-lane${hot ? " hot" : ""}${only && only !== r.row.id ? " dim" : ""}${only === r.row.id ? " sel" : ""}`}
                tabIndex={0}
                role="button"
                aria-label={only === r.row.id ? `Show every company` : `Show only ${name}`}
                onClick={() => setOnly(only === r.row.id ? null : r.row.id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOnly(only === r.row.id ? null : r.row.id))}
              >
                <rect x="0" y={y - LH / 2 + 2} width={W} height={LH - 4} rx="12" className="rv-hit" />
                <line x1={lx} x2={rx} y1={y} y2={y} className="rv-base" />
                {edge && (
                  <g data-edge-mark={edge.why}>
                    <circle cx={lx + 8} cy={y} r="5" className="rv-dot old" onMouseEnter={(e) => show(e, edge.sig.line, edgeWords)} onMouseLeave={() => setTip(null)}>
                      <title>{`${edge.sig.line}. ${edgeWords}`}</title>
                    </circle>
                    {/* Its words sit above the lane, clear of the dots; with dots on the lane the mark's tooltip says them. */}
                    {!sigs.length && (
                      <text className="rv-on" x={lx + 8} y={y - 10} {...(edge.why === "before" ? { "data-before": true } : {})}>
                        {edgeWords}
                      </text>
                    )}
                  </g>
                )}
                {sigs.map((g, k) => {
                  const fresh = now - dayMs(g.at!) < 7 * DAY;
                  const cx = Math.max(lx + 8, Math.min(rx - 8, x(g.at!)));
                  const words = `${dateWords(g.at, today)} · ${kindLabel(g.kind, null)}`;
                  return (
                    <g key={k}>
                      {fresh && <circle cx={cx.toFixed(1)} cy={y} r="17" className="rv-glow" />}
                      {/* Live: a lime pulse around a signal from this week (the brand's one lime accent here; gold stays what Merlin found). */}
                      {fresh && <circle cx={cx.toFixed(1)} cy={y} r="12" className="rv-pulse" />}
                      <circle
                        cx={cx.toFixed(1)}
                        cy={y}
                        r={fresh ? 9 : 6.5}
                        className={`rv-dot ${fresh ? "new" : "old"}`}
                        onMouseEnter={(e) => show(e, g.line, words)}
                        onMouseLeave={() => setTip(null)}
                      >
                        <title>{`${g.line}. ${words}`}</title>
                      </circle>
                    </g>
                  );
                })}
                {/* The company's own logo (the same one as every list), its lettered tile under it. Split: the list beside it
                    carries the logo and the name, level with this lane, so the lane draws only its dots. */}
                {!split && (
                  <>
                    <rect x={phone ? 6 : 2} y={y - 14} width="28" height="28" rx="7" fill={r.i.c.hidden && !r.row.name ? "var(--m-line-2)" : "var(--m-am-soft)"} />
                    <text x={phone ? 20 : 16} y={y + 5} textAnchor="middle" className="rv-ini">
                      {r.i.c.hidden && !r.row.name ? "" : name.slice(0, 1)}
                    </text>
                    {(!r.i.c.hidden || r.row.name) && <SvgLogo id={r.i.c.id} x={phone ? 6 : 2} y={y - 14} />}
                  </>
                )}
                {!phone && !split && (
                  <>
                    <text className="rv-t" x="42" y={y - 1}>
                      {name.length > 28 ? `${name.slice(0, 27)}…` : name}
                    </text>
                    <text className="rv-s" x="42" y={y + 15}>
                      {facts ? `${facts.length > 30 ? `${facts.slice(0, 29)}…` : facts}` : GROUP_WORD[r.group]}
                      {hot ? " · new this week" : edge?.why === "ongoing" && !sigs.length ? " · still true" : ""}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
        </div>
        </div>
        )}
        {tip && (
          <div className="m-tip" style={{ left: tip.x, top: tip.y, transform: "translate(-50%, calc(-100% - 10px))" }}>
            <b>{tip.t}</b>
            <small>{tip.s}</small>
          </div>
        )}
      </div>
      {rows.length > LANES && <p className="m-small rv-more">The first {LANES} of {rows.length} here. Every company is in the list below.</p>}
    </section>
  );
}

/** "Strong", "Building" or "Early", with why (how many signals, the newest one's day), as a chip. */
function Strength({ row, today, plain }: { row: RadarRow; today: string; /** Inside another button (the timeline's list): a chip that says it in its title, not a control. */ plain?: boolean }) {
  const st = strengthOf(row, today);
  const help = `${STRENGTH_HELP[st.word]}${st.reason ? ` Here: ${st.reason}.` : ""}`;
  if (plain)
    return (
      <span className={`cbs cbs-st cbs-${st.word.toLowerCase()}`} title={help} data-sig-chip={st.word}>
        <span className="cbs-b">{st.word}</span>
      </span>
    );
  return (
    <span className={`cb-st ${st.word.toLowerCase()}`}>
      <SigTag cls={`cbs-st cbs-${st.word.toLowerCase()}`} word={st.word} help={`${STRENGTH_HELP[st.word]}${st.reason ? ` Here: ${st.reason}.` : ""}`} />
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
/** The one line under it: which companies, in what order. */
const topSub = (any = false) => (any ? "Any company, strongest first." : "Companies that fit your ideal client, strongest first.");

/** A company's logo inside the timeline's SVG: /api/logo/<public id>, over the lettered tile; a company with no logo keeps its tile. */
function SvgLogo({ id, x, y }: { id: string; x: number; y: number }) {
  const src = `/api/logo/${encodeURIComponent(id)}`;
  const [bad, setBad] = useState(false);
  // A busy answer (the server is still reading the company's site) is asked again, as every other logo is (logoFailed).
  const [n, setN] = useState(0);
  if (bad || isNoLogo(src) || !/^c_[\w-]{6,40}$/.test(id)) return null;
  return (
    <g>
      <clipPath id={`rvc-${id}`}>
        <rect x={x} y={y} width="28" height="28" rx="7" />
      </clipPath>
      <image
        key={n}
        href={logoSrc(src, n)}
        x={x}
        y={y}
        width="28"
        height="28"
        clipPath={`url(#rvc-${id})`}
        preserveAspectRatio="xMidYMid slice"
        className="rv-logo"
        onError={() => (setBad(true), logoFailed(src, (k) => (setN(k), setBad(false))))}
      />
    </g>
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
