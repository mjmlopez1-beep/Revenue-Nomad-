"use client";

/**
 * Crystal Ball as the owner approved it on Dec 31, 2026 (RN_LOOK5, lib/look5.ts): who is about to need the member, and why now. The
 * best one large, with what happened and when, and its one next step; then the rest, a card each, in the order they always had.
 * The table (Table5.tsx), with every sort and column it had, is one tap away beside Filter, and stays the member's choice.
 *
 * Crystal.tsx works out what is listed; nothing here ranks. What a card says is lib/look5/why.ts, its button ./step.tsx.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import onDemand from "../../onDemand";
import { useToast } from "../../../ui/shared";
import { usePlace } from "../../../ui/place";
import { cappedCount } from "@/lib/priceWords";
import { TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { NO_SIGNALS_TODAY, RANGE_RULE, STRENGTH_LEGEND, type RadarRange, type RadarRow, type RadarView } from "@/lib/radar/types";
import { TUNE_GROUPS, type TuneGroup } from "@/lib/radar/tune";
import { gapWords, leaderOfRec, whoLeadsAsk } from "@/lib/read/leaderStatus";
import { decidesFor, sizeOnFile } from "@/lib/decidesTitle";
import { firstOf } from "@/lib/partners";
import { buildMove } from "@/lib/moves";
import { whyNow, type Why } from "@/lib/look5/why";
import { openLookalikes, type AppCtx } from "../../shell/pages";
import { openPlans } from "../../Billing";
import { BallArt } from "../../ball";
import { HowThis } from "../../HowThis";
import { PassButton } from "../../PeerSheets";
import { crystalButton, firstMoveHere, rangesWorthShowing } from "../../todayModel";
import { useUi } from "../../ui";
import { shown as cellOf, type CoInfo } from "../../model";
import { useKnown, loadPaths } from "../../network/usePaths";
import { HiringNow } from "../../hiring/HiringNow";
import { ActNowPanel, MySignalsSheet } from "../ActNow";
import { CO_ACT_WORDS } from "../coActs";
import { setCrystalView, setLikeSeed, type CrystalView } from "../crystalView";
import { KindChip, Strength, WhyPanel, usePipeAdd, type CRow } from "../Crystal";
import { useCoActs } from "../data";
import { dealWord } from "../dealState";
import { PageShell } from "../frames";
import { Ic } from "../icons";
import { useLookCount } from "../lookCount";
import { coFacts, coLine, coTitle, plural } from "../model";
import { Av, CoLogo, RowMenu, Wait, type MenuItem } from "../parts";
import { GROUP_HELP, GROUP_WORD, STRENGTHS, STRENGTH_HELP } from "../signalWords";
import { UnlockCoButton } from "../UnlockCoButton";
import { Filter5 } from "./Filter5";
import { NotForMe } from "./Out5";
import { SourceLogo } from "../SourceLogo";
import { Art5, Card5, Dates, FaceSwitch, L5_TONE, Side5, Strip, useFace5 } from "./parts";
import { StepButton, useStep5 } from "./step";

const Table5 = onDemand((loading) => dynamic(() => import("./Table5").then((m) => m.Table5), { ssr: false, loading }), { wait: () => <Wait line="Reading your Crystal Ball" shape="list" /> });

type Kind5 = "all" | "new" | "actnow" | TuneGroup;
/** The chips' words: one shorter than the panel's. */
const CHIP: Record<TuneGroup, string> = { ...GROUP_WORD, adj: "Hired a fractional" };
/** This many or fewer in the whole list: the page shows where more come from. */
const FEW = 3;

/** Signals, Lookalikes and Visitors, on every view of Crystal Ball, with `end` at their right. */
export function Tabs5({ on, n, looking, end }: { on: CrystalView; n: number | null; looking: boolean; end?: ReactNode }) {
  const seen = useLookCount(looking);
  const tab = (k: CrystalView, l: string, num: number | null) => (
    <button key={k} type="button" aria-pressed={on === k} className={on === k ? "on" : ""} onClick={() => setCrystalView(k)} data-crystal-view={k} {...(k === "lookalikes" ? { "data-crystal-lookalikes": "" } : k === "looking" ? { "data-crystal-looking": "" } : {})}>
      {l}
      {num ? <em>{num.toLocaleString("en-US")}</em> : null}
    </button>
  );
  return (
    <div className="l5-top">
      <div className="l5-tabs" role="group" aria-label="Crystal Ball view" data-crystal-views>
        {tab("signals", "Signals", n)}
        {tab("lookalikes", "Lookalikes", null)}
        {looking && tab("looking", "Visitors", seen)}
      </div>
      {end}
    </div>
  );
}

/** Everything a card says and does, worked out once for the large one and the small ones. */
export function useCard(r: CRow, p: { c: AppCtx; fn: string | null; today: string; onExplore: (r: CRow) => void; onWhy: (id: string) => void; onNotNow: (r: CRow) => void }) {
  const { c, fn, today } = p;
  const ui = useUi();
  const { row, i } = r;
  const name = i.c.hidden ? row.name ?? i.c.shownName ?? null : i.c.name;
  const title = name ?? (((x) => (x ? `${x} company` : "Locked company"))(cellOf(i.c.cells.industry)));
  const why = useMemo(() => whyOf(i, row, c, today), [i, row, c, today]);
  const mayOpen = firstMoveHere(c.me, r.move);
  const pipe = usePipeAdd(i, mayOpen);
  const acts = useCoActs();
  const { step, go, sheet } = useStep5(i);
  const [refer, setRefer] = useState(false);
  const lead = useMemo(() => leaderOfRec(i.c, fn), [i.c, fn]);
  const gapAsk = !i.c.hidden && !!fn && row.kinds.includes("gap") && gapWords(lead, fn).ask;
  const explore = () => p.onExplore(r);
  const cb = mayOpen && i.c.hidden && !row.name ? crystalButton(c.me, undefined, row.id) : null;

  // Until the company's record is here, who the page already knows there; the button waits for the record's own word.
  const known = useKnown().known;
  const own = (known?.people ?? []).find((x) => x.company === i.c.id && !x.away) ?? null;
  const dec = i.c.hidden || own ? null : i.people.find((x) => x.p.cells.name?.s === "value" && /decision maker|hiring/i.test(x.p.cells.relationship?.s === "value" ? x.p.cells.relationship.v : "") && decidesFor(x.p, c.me.function, i.c.name, sizeOnFile(i.c))) ?? null;
  const who = step.who !== undefined ? step.who : own ? { name: own.name, say: `You know ${firstOf(own.name)}`, marks: own.marks } : dec?.p.cells.name?.s === "value" ? { name: String(dec.p.cells.name.v), say: `${dec.p.cells.name.v} decides` } : null;

  const items: MenuItem[] = [
    { icon: "eye", label: "Open the company", onClick: explore, act: "open" },
    ...(!i.c.hidden && pipe.inPipe
      ? [{ icon: "check" as const, label: dealWord(pipe.deal), onClick: explore, act: "pipeline" }]
      : !i.c.hidden || pipe.lockedAdd
        ? [{ icon: "plus" as const, label: CO_ACT_WORDS.pipeline, ...(pipe.lockedAdd ? { sub: "Opens it free, then adds it" } : {}), disabled: pipe.opening || pipe.acts.busy === i.c.id, onClick: () => void (i.c.hidden ? pipe.openAndAdd() : pipe.addPipe()), act: "pipeline" }]
        : []),
    { icon: "info", label: "Why it matters", onClick: () => p.onWhy(row.id), act: "why" },
    ...(gapAsk ? [{ icon: "team" as const, label: whoLeadsAsk(fn!), onClick: () => ui.openAdd({ companyId: i.c.id, mode: "person" }), act: "leads" }] : []),
    { icon: i.c.following ? "check" : "eye", label: i.c.following ? "Watching" : "Watch", sub: i.c.following ? "Stop watching it" : "Tell me when it moves", onClick: () => void acts.follow(row.id, !i.c.following), act: "watch" },
    ...(!i.c.hidden ? [{ icon: "send" as const, label: "Refer it to a fractional", onClick: () => setRefer(true), act: "refer" }] : []),
    { icon: "x", label: "Not now", onClick: () => p.onNotNow(r), act: "notnow" },
  ];
  const button = (className: string) =>
    !i.c.hidden ? (
      <StepButton step={step} go={go} className={className} />
    ) : cb?.kind === "crystal" ? (
      <button type="button" className={className} onClick={explore} data-step="unlock" title="Your first move today opens free, with all but rates, emails and phones.">
        {c.me.crystal === "one" ? "Unlock free" : cb.label}
      </button>
    ) : row.name ? (
      <button type="button" className={className} onClick={explore} data-step="open">
        Open the company
      </button>
    ) : (
      <UnlockCoButton i={i} coin className={className} onOpened={explore} />
    );
  const menu = <RowMenu label={`More for ${title}`} title={title} items={items} className="l5-dots" />;
  const rest = (
    <>
      {sheet}
      {!i.c.hidden && refer && <PassButton company={i.c.id} from="crystal" open onClose={() => setRefer(false)} />}
    </>
  );
  return { name, title, why, who, button, menu, rest, explore, locked: i.c.hidden && !name };
}
/** Why now, for a row of the list: the one function's words, on the open role in the member's function where there is one. */
export function whyOf(i: CoInfo, row: RadarRow, c: Pick<AppCtx, "me">, today: string): Why | null {
  const open = buildMove(i.c, row, undefined, c.me, true).open ?? null;
  return whyNow({ name: i.c.hidden ? row.name ?? i.c.shownName ?? null : i.c.name, row, open: open ? { title: open.title, work: open.work, since: open.since } : null, today });
}

export type Pass = Parameters<typeof useCard>[1];
function Who({ r, explore, title, s }: { r: CRow; explore: () => void; title: string; s: number }) {
  return (
    <button type="button" className="l5-co" onClick={explore} data-card-open aria-label={`Open ${title}`}>
      <CoLogo i={r.i} s={s} name={r.row.name} />
      <b>{title}</b>
    </button>
  );
}
function Hero({ r, p, busy }: { r: CRow; p: Pass; busy: boolean }) {
  const x = useCard(r, p);
  return (
    <section className="l5-hero" data-hero={r.row.id} data-card={r.row.id}>
      <div className="l5-say">
        <div className="l5-who">
          <Who r={r} explore={x.explore} title={x.title} s={44} />
          {x.menu}
        </div>
        <h2>{x.why!.line}</h2>
        <div className="l5-acts">
          {x.button("l5-go")}
          <button type="button" className="l5-ln" disabled={busy} onClick={() => p.onNotNow(r)}>
            Not now
          </button>
        </div>
        {x.rest}
      </div>
      <Art5>
        <Dates facts={x.why!.facts} />
      </Art5>
    </section>
  );
}
function CoCard({ r, p }: { r: CRow; p: Pass }) {
  const x = useCard(r, p);
  const news = r.group === "grow" && r.row.kinds[0] === "news";
  return (
    <Card5 tone={news ? "lilac" : L5_TONE[r.group]} data-card={r.row.id} data-group={r.group} data-locked={x.locked ? "" : undefined}>
      <header>
        <Who r={r} explore={x.explore} title={x.title} s={48} />
        {x.menu}
      </header>
      <h3>{x.why?.head ?? "Fits your ideal client"}</h3>
      {(x.why?.when || x.locked) && <p>{x.why?.when ?? coFacts(r.i)}</p>}
      {x.who && (
        <span className="l5-kn">
          <Av name={x.who.name} s={28} />
          {x.who.say}
          {x.who.marks?.length ? <SourceLogo marks={x.who.marks} /> : null}
        </span>
      )}
      {x.button("l5-bt")}
      {x.rest}
    </Card5>
  );
}

/** Why a company is here, in the middle of the screen: what Merlin sees, how it fits, who leads there, its next step, and Not for me. */
function WhySide({ r, p, onClose }: { r: CRow; p: Pass; onClose: () => void }) {
  const { row, i } = r;
  const { fn, today } = p;
  const x = useCard(r, p);
  const lead = fn ? i.leads.find((l) => l.fn === fn && l.kind === "full-time") : null;
  const read = i.c.leads?.teamAt;
  return (
    <Side5
      title={row.name ?? coTitle(i)}
      onClose={onClose}
      foot={
        <>
          {x.button("l5-go")}
          {x.rest}
        </>
      }
    >
      <p className="l5-sub">{coLine(i)}</p>
      <div className="l5-tags">
        <Strength row={row} today={today} />
        <KindChip group={r.group} />
      </div>
      <div className="l5-why">
        <WhyPanel row={row} i={i} fn={fn} today={today} />
      </div>
      {fn && (lead || read) ? (
        <section data-why-leads>
          <h3>Who leads {fn} there</h3>
          <p>{lead ? `${lead.how === "members" ? "Members say" : "Their team page shows"} a full-time ${lead.role ?? `${fn} leader`}.` : `Their team page names no full-time ${fn} leader.`}</p>
        </section>
      ) : null}
      <NotForMe i={i} name={x.name} fn={fn} onDone={onClose} />
    </Side5>
  );
}

/** Where more companies come from, when the list is short. */
function FindMore({ c, outside, fn, anyCo, onSee }: { c: AppCtx; outside: number; fn: string | null; anyCo: boolean; onSee: () => void }) {
  const client = useMemo(() => {
    const mine = (c.me.clients ?? []).flatMap((m) => ((i) => (i && !i.c.hidden ? [{ m, i }] : []))(c.byId.get(m.id)));
    return mine.find((x) => x.m.current) ?? mine[0] ?? null;
  }, [c.me.clients, c.byId]);
  const inds = c.me.icp?.industries.length ?? 0;
  return (
    <section className="l5-more" data-find-more>
      <h2 className="l5-h2">Find more companies</h2>
      <div className="l5-gr">
        {outside > 0 && fn && (
          <Card5 tone="peach">
            <span className="l5-tile">
              <Ic n="trend" />
            </span>
            <h3>{outsideSay(outside, fn, anyCo)}</h3>
            <button type="button" className="l5-bt" onClick={onSee}>
              See them
            </button>
          </Card5>
        )}
        <Card5 tone="lime">
          {client ? (
            <CoLogo i={client.i} s={48} />
          ) : (
            <span className="l5-tile">
              <Ic n="layers" />
            </span>
          )}
          <h3>{client ? `Find companies like ${client.i.c.name}.` : "Find companies like one you know."}</h3>
          {client && <p>{client.m.words}</p>}
          <button type="button" className="l5-bt" onClick={() => (client && setLikeSeed(client.i.c.id), openLookalikes(c))}>
            Find lookalikes
          </button>
        </Card5>
        <Card5 tone="sky">
          <span className="l5-tile">
            <Ic n="sliders" />
          </span>
          <h3>{anyCo || !inds ? "Add industries to your ideal client." : "Add more industries to your ideal client."}</h3>
          {inds > 0 && <p>You have {plural(inds, "industry", "industries")} now</p>}
          <button type="button" className="l5-bt" onClick={c.openProfile}>
            {anyCo ? "Set ideal client" : "Edit ideal client"}
          </button>
        </Card5>
      </div>
    </section>
  );
}
const outsideSay = (n: number, fn: string, anyCo: boolean) => (anyCo ? `${plural(n, "more company is", "more companies are")} hiring for ${fn}.` : `${plural(n, "company", "companies")} outside your ideal client ${n === 1 ? "is" : "are"} hiring for ${fn}.`);

export function Crystal5(x: {
  c: AppCtx;
  view: RadarView | null;
  pend: boolean;
  fn: string | null;
  today: string;
  /** The whole list, the part of it under the chip that is on, and the ones of that drawn so far. */
  rows: CRow[];
  list: CRow[];
  shown: CRow[];
  kind: Kind5;
  setKind: (k: Kind5) => void;
  groups: { k: TuneGroup; n: number }[];
  newN: number;
  actN: number;
  inBall: Set<string>;
  none: boolean;
  outside: number;
  ranges: RadarRange[];
  why: ReadonlySet<string>;
  setWhy: (f: (o: Set<string>) => Set<string>) => void;
  onExplore: (r: CRow) => void;
  onMore: () => void;
}) {
  const { c, view, pend, fn, today, kind, setKind } = x;
  const { me } = c;
  const s = c.shell;
  const ui = useUi();
  const toast = useToast();
  const [face, setFace] = useFace5("cb", me.id);
  const [filter, setFilter] = usePlace<boolean>("cb.filter", false);
  const [mySignals, setMySignals] = useState(false);
  const roles = kind === "role";
  const anyCo = !!view?.anyCompany;

  // Not now: gone at once, and for good (the list and the table's "Not in your ball" bring it back).
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const saying = useRef(false);
  const notNow = async (r: CRow) => {
    if (saying.current) return;
    const id = r.row.id;
    saying.current = true;
    setGone((g) => new Set([...g, id]));
    const back = () => setGone((g) => new Set([...g].filter((y) => y !== id)));
    const a = await ui.act({ type: "move", id, op: "snooze", gone: true }, { quiet: true, silentError: true });
    saying.current = false;
    if (!a.ok) return void (back(), toast(a.message || "That didn't save. Try again.", true));
    void loadPaths(true);
    toast("Removed from your list.", false, {
      action: {
        label: "Undo",
        onClick: () =>
          void ui.act({ type: "move", id, op: "undo" }, { quiet: true, silentError: true }).then((u) => {
            if (!u.ok) return toast(u.message || "That didn't save. Try again.", true);
            back();
            void loadPaths(true);
            s.radar.reload();
          }),
      },
    });
  };
  /** The ones ticked in the table, all at once. */
  const notNowMany = async (ids: string[]) => {
    setGone((g) => new Set([...g, ...ids]));
    const back = (xs: readonly string[]) => setGone((g) => new Set([...g].filter((y) => !xs.includes(y))));
    const done: string[] = [];
    for (const id of ids) if ((await ui.act({ type: "move", id, op: "snooze", gone: true }, { quiet: true, silentError: true })).ok) done.push(id);
    if (done.length < ids.length) back(ids.filter((id) => !done.includes(id))), toast("Some didn't save. Try again.", true);
    if (!done.length) return;
    void loadPaths(true);
    s.radar.reload();
    toast(`${plural(done.length, "company", "companies")} removed from your list.`, false, {
      action: {
        label: "Undo",
        onClick: () =>
          void (async () => {
            for (const id of done) await ui.act({ type: "move", id, op: "undo" }, { quiet: true, silentError: true });
            back(done);
            void loadPaths(true);
            s.radar.reload();
          })(),
      },
    });
  };
  const left = (rs: CRow[]) => (gone.size ? rs.filter((r) => !gone.has(r.row.id)) : rs);
  const rows = left(x.rows);
  const list = left(x.list);
  const p: Pass = { c, fn, today, onExplore: x.onExplore, onWhy: (id) => x.setWhy((o) => new Set([...o, id])), onNotNow: (r) => void notNow(r) };

  // The large card: the first of the list, in its own order, with a fact that has a day, as strong as the one on top.
  const hero = useMemo(() => {
    const top = list[0]?.row.band;
    return list.slice(0, 12).find((r) => r.row.band === top && (whyOf(r.i, r.row, { me }, today)?.facts.length ?? 0) > 0) ?? null;
  }, [list, me, today]);
  const cards = left(x.shown).filter((r) => r !== hero);
  const few = !pend && rows.length <= FEW;
  const n = pend ? null : rows.length;
  const why = [...x.why].map((id) => x.rows.find((r) => r.row.id === id)).find((r) => !!r);

  const chips = [
    { k: "all" as Kind5, l: "All", n, tone: "sand" },
    ...(me.signals ? [{ k: "actnow" as Kind5, l: "Act now", n: pend ? null : x.actN, tone: "sand" }] : []),
    { k: "new" as Kind5, l: "New this week", n: pend ? null : x.newN, tone: "lime" },
    // Its own list, of every open role: no count of this one (Crystal.tsx).
    { k: "role" as Kind5, l: CHIP.role, n: null, tone: "peach" },
    ...x.groups.map((g) => ({ k: g.k as Kind5, l: CHIP[g.k], n: pend ? null : g.n, tone: g.k === "adj" ? "sand" : L5_TONE[g.k] })),
  ].filter((y) => y.k === "all" || y.k === "role" || y.n === null || y.n > 0 || y.k === kind);

  const top = (
    <Tabs5
      on="signals"
      n={n}
      looking={!!me.visitors}
      end={
        <div className="l5-end">
          <FaceSwitch face={face} set={setFace} />
          <button type="button" className="l5-flt" onClick={() => setFilter(true)} data-filter-open aria-label="Filter">
            <Ic n="sliders" />
            <span>Filter</span>
          </button>
        </div>
      }
    />
  );
  const panels = (
    <>
      {filter && <Filter5 c={c} view={view} tune={view?.tune} range={pend ? (s.radar.asked as RadarRange) : view?.range ?? null} ranges={x.ranges} n={n} anyCo={anyCo} onSignals={me.signals ? () => (setFilter(false), setMySignals(true)) : null} onClose={() => setFilter(false)} />}
      {mySignals && <MySignalsSheet onClose={() => setMySignals(false)} />}
      {why && <WhySide key={why.row.id} r={why} p={p} onClose={() => x.setWhy(() => new Set())} />}
    </>
  );

  return (
    <PageShell template="list" className="l5">
      <h1 className="sr-only">Crystal Ball</h1>
      {top}
      {!roles && !view?.ready ? (
        <Card5 tone="gold" className="wide">
          <h2 className="l5-h2">Tell Merlin your function.</h2>
          <button type="button" className="l5-bt" onClick={c.openProfile}>
            Set your function
          </button>
        </Card5>
      ) : (
        <div className="l5-body" data-pending={pend || undefined} aria-busy={pend || undefined}>
          {hero && face === "cards" && !roles && kind !== "actnow" && <Hero key={hero.row.id} r={hero} p={p} busy={false} />}
          <div className="l5-ch l5-kinds" role="tablist" aria-label="Kind of signal">
            {chips.map((y) => (
              <button key={y.k} type="button" role="tab" aria-selected={kind === y.k} className={kind === y.k ? "on" : y.tone} onClick={() => setKind(y.k)} data-kind={y.k} title={y.k in GROUP_HELP ? GROUP_HELP[y.k as TuneGroup] : undefined}>
                {y.l}
                {y.n !== null && <b>{y.n}</b>}
              </button>
            ))}
          </div>
          {x.none && !roles && <Strip k="none">{NO_SIGNALS_TODAY}</Strip>}
          {roles && <HiringNow embedded />}
          {kind === "actnow" && <ActNowPanel inBall={x.inBall} onSettings={() => setMySignals(true)} />}
          {!roles && kind !== "actnow" && (
            <>
              {face === "table" && !pend ? (
                <Table5 rows={left(x.list)} all={rows.length} p={p} ranges={rangesWorthShowing(view?.ranges) ? (view?.ranges ?? []).filter((r) => x.ranges.includes(r.range)) : []} range={view?.range ?? null} out={view?.out ?? []} onRemoved={notNowMany} />
              ) : cards.length > 0 ? (
                <div className="l5-gr" data-cards={cards.length}>
                  {cards.map((r) => (
                    <CoCard key={r.row.id} r={r} p={p} />
                  ))}
                </div>
              ) : hero ? null : pend ? (
                <Wait line="Reading your Crystal Ball" retry={s.radar.reload} shape="cards" rows={3} />
              ) : (
                <Card5 tone="gold" className="wide">
                  <BallArt size={120} />
                  <h2 className="l5-h2">{rows.length ? "Nothing here this week." : "No early signals yet."}</h2>
                  <button type="button" className="l5-bt" data-empty-fix onClick={rows.length ? () => setKind("all") : c.openProfile}>
                    {rows.length ? "See every company" : anyCo ? "Set your ideal client" : "Change your ideal client"}
                  </button>
                </Card5>
              )}
              {face === "cards" && x.list.length > x.shown.length && (
                <div className="l5-next" data-more>
                  <button type="button" className="l5-bt" onClick={x.onMore}>
                    Show {Math.min(20, x.list.length - x.shown.length)} more
                  </button>
                </div>
              )}
              {few ? (
                <FindMore c={c} outside={x.outside} fn={fn} anyCo={anyCo} onSee={() => setKind("role")} />
              ) : (
                x.outside > 0 &&
                fn && (
                  <Strip k="outside" button="See them" onClick={() => setKind("role")}>
                    {outsideSay(x.outside, fn, anyCo)}
                  </Strip>
                )
              )}
              {view?.trialCap && <Strip k="trial">{cappedCount(TRIAL_OPENS_DAILY)}</Strip>}
              {view?.total || view?.freeCap ? (
                <Strip k="free" tone="gold" button="See Pro" onClick={() => openPlans("crystal")}>
                  Pro opens every company in Crystal Ball.
                </Strip>
              ) : null}
            </>
          )}
          <HowThis>
            <p>{RANGE_RULE}</p>
            <p>{STRENGTH_LEGEND}</p>
            <ul>
              {STRENGTHS.map((w) => (
                <li key={w}>{STRENGTH_HELP[w]}</li>
              ))}
              {TUNE_GROUPS.map((g) => (
                <li key={g.key}>
                  <b>{GROUP_WORD[g.key]}.</b> {GROUP_HELP[g.key]}
                </li>
              ))}
            </ul>
          </HowThis>
        </div>
      )}
      {panels}
    </PageShell>
  );
}
