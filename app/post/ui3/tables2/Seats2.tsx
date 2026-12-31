"use client";

/**
 * Seats as a table or cards (RN_TABLES2): the owner's drawings of Dec 31, 2026, in the look of the Companies page. The list, its
 * filters and its search are the table's own (AppCtx TableCtx), so the address and a saved view follow it, and every cell keeps
 * the locks and prices it had. A seat opens in the middle of the screen, with everyone on it.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useMore, usePlace } from "../../../ui/place";
import { useToast } from "../../../ui/shared";
import { chipCount } from "@/lib/countRules";
import { HIRED_DEFAULT_WINDOW } from "@/lib/hired";
import { bestBuyer } from "@/lib/moves";
import { FUNCTIONS, RATES_PRO, SOURCE_LABEL } from "@/lib/tableFields";
import type { EngagementRec, PersonRec } from "@/lib/tableTypes";
import { openPlans } from "../../Billing";
import { FilterPanel } from "../../Filters";
import { SaveViewSheet } from "../../Hunt";
import { ListFailed } from "../../loadState";
import { EMPTY_FILTERS, absolutePlace, activeCount, coverOf, criteriaOf, hiredOn, icpEmpty, isDemandRole, isEndedSeat, personCoverOf, rowsFor, shown, withIcpSpelled, type CoInfo, type Row, type SortKey, type Tab } from "../../model";
import { useKnown } from "../../network/usePaths";
import { PassSheet } from "../../PeerSheets";
import { useKnownByRecord } from "../../PersonBubble";
import { pipelineAct } from "../../pipelineStore";
import type { PeopleRow } from "../../people/peopleModel";
import { nameOf, titleOf } from "../../people/peopleModel";
import { openSeatView } from "../../seatsPage/seatEdit";
import { ENDED_MONTHS, endedBand, endedFilters, monthWords, sortEnded } from "../../seatsPage/seatsModel";
import { askGo, useApp } from "../../shell/pages";
import { HeldBy, NameAndTitle, engCell } from "../../Tables";
import { useUi } from "../../ui";
import { VerifyHost, VerifyPanel, type VerifyTarget } from "../../Verify";
import { seatCell } from "../../workbench/cells";
import { SelectionBar } from "../../workbench/SelectionBar";
import { ToolsPanel } from "../../workbench/ToolsPanel";
import type { ToolDo, ToolTab } from "../../workbench/tools";
import { useWorkbenchSort, type ExtraSorts } from "../../workbench/useWorkbenchSort";
import { Many, One } from "../companies/pops";
import { picOf, seatsOf, type SeatLine } from "../coIntel";
import { PageShell } from "../frames";
import { useUi3Head } from "../head";
import { coTitle } from "../model";
import { Av, Wait } from "../parts";
import { PersonCard } from "../PersonCard";
import { knownHolder } from "../personNote";
import { useRecords } from "../recordStore";
import { SourceLogo } from "../SourceLogo";
import { PersonNext, viaOf } from "./PersonBits";
import { AddBtn, Btn, Card, Co, Columns, Dash, Find, Lock, Mu, PickBar, SaveView, Sigs, Table, Tag, ToolsMenu, Top, Two, UnlockCo, Win, useCols, useFace, usePicked, type ToolLine } from "./parts";
import { AskHolder, StepSheet, WriteTo, companiesOf, refTo } from "./shared";
import { C, FN_C, SEAT_HEADS, SEAT_LISTS, SEAT_SIGS, SEAT_TABS, T, firstName, inMonth, plain, rateShort, type SeatList, type SeatSig, type SeatTab2 } from "./words";
import "../companies/companies.css";
import "../../workbench/workbench.css";
import "./tables2.css";

const PAGE = 50;
const LEAD = { k: "company", l: "Company", d: "on" } as const;
type SRow = Row & { e: EngagementRec };
const val = (e: EngagementRec, f: string): string | null => shown(e.cells[f]);
const going = (e: EngagementRec) => !e.yours ? val(e, "status") === "Active" && !isDemandRole(e) : !isEndedSeat(e) && !isDemandRole(e);
const noName = (e: EngagementRec) => !!e.claimable && (!e.cells.operator || e.cells.operator.s === "empty");
/** "VP Sales": the seat's title without the word every one of them starts with. */
const titleShort = (e: EngagementRec): string => {
  const v = val(e, "role")?.replace(/^\s*(?:fractional|interim|part[- ]time)\s+/i, "").trim();
  return v || (isDemandRole(e) ? T.open : "Fractional");
};
const whatOf = (e: EngagementRec): string => {
  const x = titleShort(e);
  const fn = val(e, "function");
  return x === "Fractional" || x === T.open ? (fn && fn !== "Other" ? `fractional ${fn} lead` : "fractional") : `fractional ${x}`;
};
/** The seat as the company page's own line reads it: who held it, by name or not, and whether they can be written to. */
const lineOf = (r: SRow, mine: string | null): SeatLine | null => seatsOf(r.i, mine).find((s) => s.id === r.e.id) ?? null;

interface SeatActs {
  open: (r: SRow) => void;
  ask: (r: SRow, s: SeatLine) => void;
  step: (r: SRow) => void;
  claim: (r: SRow) => void;
  edit: (r: SRow) => void;
}
/** The one next step at a seat: the first of these that works today. */
function SeatNext({ r, acts, mine, long, inWindow }: { r: SRow; acts: SeatActs; mine: string | null; long?: boolean; inWindow?: boolean }): ReactNode {
  const { i, e } = r;
  const at = `${whatOf(e)}, ${coTitle(i)}`;
  if (e.yours) return <Btn white l={T.edit} aria={at} act="edit" go={() => acts.edit(r)} />;
  if (i.c.hidden) return <UnlockCo i={i} short={!long} />;
  if (noName(e)) return <Btn white l={T.isYou} aria={at} act="claim" go={() => acts.claim(r)} />;
  const s = lineOf(r, mine);
  if (going(e) && s?.name) return <Btn l={`Ask ${firstName(s.name)}`} aria={at} act="ask" go={() => acts.ask(r, s)} />;
  if (isEndedSeat(e) || isDemandRole(e)) return <Btn l={long ? T.writeNote : T.write} aria={at} act="write" go={() => acts.step(r)} />;
  return inWindow ? null : <Btn l={T.view} aria={at} act="view" go={() => acts.open(r)} />;
}

export function Seats2() {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  useUi3Head([], "Seats");
  const t = c.table;
  const me = c.me;
  const live = ui.me;
  const free = live.plan?.tier === "free";
  const hasIcp = !icpEmpty(me.icp);
  const mineFn = me.function ?? null;

  /* ----- what is on screen: the table's own place, and the member's own seats beside it ----- */
  const [own, setOwn] = usePlace<boolean>("st.mine", false);
  const tab: SeatTab2 = own ? "mine" : t.filters.endedWithin > 0 ? "ended" : t.tab === "repeat" ? "repeat" : "all";
  const list: SeatList = t.tab === "unlocked" || t.tab === "following" ? t.tab : t.filters.icp ? "ideal" : "all";
  const [sig, setSig] = usePlace<SeatSig | "">("st.sig", "", { home: "" });
  const [face, setFace] = useFace("st", me.id);
  const [cols, setCols] = useCols("st", me.id, SEAT_HEADS);
  const hired = hiredOn(t.filters);
  const setTab = (k: SeatTab2) => {
    setSig("");
    setOwn(k === "mine");
    if (k === "mine") return;
    if (t.tab !== (k === "repeat" ? "repeat" : "all") && !(k !== "repeat" && (t.tab === "unlocked" || t.tab === "following"))) t.setTab(k === "repeat" ? "repeat" : "all");
    t.setFilters({ ...endedFilters(t.filters, k === "ended" ? "ended" : "all"), hiredFn: [], hiredWithin: 0 });
  };
  const setList = (k: SeatList | null) => {
    t.setTab(k === "unlocked" || k === "following" ? k : ("all" as Tab));
    t.setFilters({ ...t.filters, icp: k === "ideal" });
  };
  const pickSig = (k: SeatSig | null) => {
    if ((k === "hired") !== hired && !own) t.setFilters({ ...t.filters, hiredFn: [], hiredWithin: k === "hired" ? HIRED_DEFAULT_WINDOW : 0 });
    setSig(k && (k !== "hired" || own) ? k : "");
  };
  const onSig: SeatSig | null = sig || (hired && !own ? "hired" : null);

  /* ----- the rows ----- */
  const every = useMemo(() => rowsFor("engagements", c.infos).filter((r): r is SRow => !!r.e), [c.infos]);
  const yours = useMemo(() => every.filter((r) => r.e.yours), [every]);
  const words = t.query.trim().toLowerCase();
  const base = useMemo(() => {
    if (own) return words ? yours.filter((r) => [r.i.c.name, val(r.e, "role"), val(r.e, "function")].filter(Boolean).join(" ").toLowerCase().includes(words)) : yours;
    const rows = t.rows.filter((r): r is SRow => !!r.e);
    return t.filters.endedWithin > 0 && !t.sortPicked ? (sortEnded(rows) as SRow[]) : rows;
  }, [own, yours, words, t.rows, t.filters.endedWithin, t.sortPicked]);
  const since = useMemo(() => new Date(Date.now() - HIRED_DEFAULT_WINDOW * 30.5 * 86_400_000).toISOString().slice(0, 7), []);
  const passes = (r: SRow, k: SeatSig | ""): boolean => (k === "going" ? going(r.e) : k === "rate" ? !!val(r.e, "rate") : k === "noname" ? noName(r.e) : k === "hired" ? (val(r.e, "start") ?? "") >= since : true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const listed = useMemo(() => (sig ? base.filter((r) => passes(r, sig)) : base), [base, sig]);
  const filterN = activeCount(t.filters) + (t.filters.icp ? 1 : 0);
  /** Something narrows the list: with nothing on, All Seats never says how many seats Merlin holds (lib/countRules.ts). */
  const narrowed = own || tab !== "all" || filterN > 0 || !!words || t.tab !== "all";
  const say = (n: number | undefined, scoped = narrowed): number | null => (n === undefined || c.waiting ? null : scoped ? n : (chipCount(n, every.length, false) ?? null));
  const sigN = useMemo(() => {
    const out = { hired: 0, going: 0, rate: 0, noname: 0 } as Record<SeatSig, number>;
    for (const r of base) for (const s of SEAT_SIGS) if (passes(r, s.k)) out[s.k]++;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);
  const hiredN = own ? sigN.hired : (t.facets.hiredWithin?.[HIRED_DEFAULT_WINDOW] ?? sigN.hired);

  const sorts: ExtraSorts = useMemo(() => ({ role: { get: (r) => (r.e ? titleShort(r.e) : null) } }), []);
  const heads = SEAT_HEADS.filter((h) => cols.includes(h.k));
  const sorter = useWorkbenchSort(listed, useMemo(() => [{ id: "company", label: "Company" }, ...SEAT_HEADS.map((h) => ({ id: h.k, label: h.l }))], []), "seats2", sorts);
  const listKey = `${tab}|${t.tab}|${sig}|${words}|${t.sort}|${JSON.stringify(t.filters)}`;
  const [limit, setLimit] = useMore("seats.rows", listKey, PAGE);
  const rows = (face === "table" ? sorter.rows : listed).slice(0, limit);
  const pk = usePicked(listKey);
  const picked = rows.filter((r) => pk.picked.has(r.key));
  const loading = c.waiting || (!own && (t.listWaits || t.recordType !== "engagements"));

  /* ----- what a tap does ----- */
  const [seat, setSeat] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ r: SRow; s: SeatLine } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [claim, setClaim] = useState<{ t: VerifyTarget; r: SRow } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [refer, setRefer] = useState<CoInfo[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [tools, setTools] = useState<{ tab: ToolTab; run: string | null } | null>(null);
  const acts: SeatActs = {
    open: (r) => setSeat(r.e.id),
    ask: (r, s) => setAsk({ r, s }),
    step: (r) => setStep(r.i.c.id),
    claim: (r) => (setSeat(null), setClaim({ t: { engagementId: r.e.id, named: false }, r })),
    edit: (r) => openSeatView(c.openSeats, r.e.id),
  };
  const seatRow = seat ? every.find((r) => r.e.id === seat) ?? null : null;
  const toPipeline = async () => {
    const all = companiesOf(picked).filter((i) => !i.c.hidden);
    if (!all.length) return toast("Unlock the company first. Then you can add it to your pipeline.", true);
    const r = await pipelineAct({ type: "pipeline.add", companyIds: all.map((i) => i.c.id) });
    toast(r.message || "Added to your pipeline.", !r.ok);
  };
  const draft = () => {
    const open = companiesOf(picked).filter((i) => !i.c.hidden);
    const able = open.filter((i) => bestBuyer(i.c, mineFn));
    if (!able.length) return toast(open.length ? "No decision maker is listed at these companies yet." : "Unlock the company first. Then Merlin writes the note.", true);
    setNotes(able.map((i) => i.c.id));
  };
  const onDo = (d: ToolDo) => {
    if (d.kind === "run") return setTools((x) => ({ tab: x?.tab ?? "enrich", run: d.col }));
    setTools(null);
    if (d.kind === "column") return setCols(cols.includes(d.col) ? cols : [...cols, d.col]);
    if (d.kind === "type") return t.setRecordType(d.type);
    if (d.kind === "page") return c.openPage(d.page);
    if (d.kind === "alert") return (d.trigger === "leader" || d.trigger === "funding") && free ? openPlans("billing") : askSave();
    if (d.kind === "evidence") return toast("When Evidence Bank opens, each of your seats starts a draft case there.");
    if (d.kind !== "action") return;
    if (!picked.length) return toast("Tick the seats first.");
    if (d.action === "pipeline") return void toPipeline();
    if (d.action === "notes") return draft();
    if (d.action === "pass") return setRefer(companiesOf(picked));
  };

  /* ----- a view of this page, kept by name ----- */
  const here = absolutePlace({ t: "engagements", v: t.tab, s: t.sortPicked, f: t.filters, q: "" });
  const saved = me.savedViews ?? [];
  const existing = saved.find((v) => v.place === here) ?? null;
  const mine = saved.filter((v) => v.kind === "seats");
  const askSave = () => {
    const cap = me.plan?.limits.savedViews;
    if (!existing && cap != null && me.onboarded && saved.length >= cap) return openPlans("views");
    setSaveOpen(true);
  };
  const save = async (name: string, email: boolean) => {
    const r = await ui.act({ type: "savedView", op: "save", name, email, place: here, criteria: criteriaOf(withIcpSpelled(t.filters, me.icp), null), list: { kind: "seats", alert: { on: email, email, slack: email } } }, { quiet: true });
    if (r.ok) toast(r.message || "Saved.");
    return r.ok;
  };

  /* ----- the cells ----- */
  const held = (r: SRow): ReactNode => {
    const { i, e } = r;
    if (e.yours) return <span className="t2-know"><Av name={me.name} s={28} you id={me.id} /><b>You</b></span>;
    if (noName(e)) return <Mu>{T.noName}</Mu>;
    const nm = val(e, "operator");
    if (nm)
      return (
        <button type="button" className="t2-who" aria-haspopup="dialog" onClick={(ev) => (ev.stopPropagation(), acts.open(r))}>
          <Av name={nm} s={28} pic={picOf(i, nm)} />
          <b>{nm}</b>
        </button>
      );
    if (isDemandRole(e)) return <Dash />;
    if (e.cells.operator?.s === "locked" && coverOf(i, e, "operator"))
      return (
        <span className="t2-know">
          <Lock s={26} />
          Hidden
        </span>
      );
    return engCell(i, e, "operator");
  };
  const endCell = (r: SRow): ReactNode => {
    const { i, e } = r;
    if (isDemandRole(e)) return <Tag c={C.gold}>{T.open}</Tag>;
    if (isEndedSeat(e)) {
      const v = val(e, "end");
      const band = endedBand(e) ?? undefined;
      if (v || coverOf(i, e, "end") || e.cells.end?.s !== "locked") return <Tag c={C.rose} title={band}>{v ? monthWords(v) : "Ended"}</Tag>;
      return engCell(i, e, "end");
    }
    return going(e) ? <Tag c={C.lime}>{T.going}</Tag> : engCell(i, e, "end");
  };
  const rateCell = (r: SRow, full = false): ReactNode => {
    const { i, e } = r;
    const cell = e.cells.rate;
    if (cell?.s === "locked" && (cell.pro || (free && !e.yours)))
      return (
        <button type="button" className="t2-pro" title={RATES_PRO} onClick={(ev) => (ev.stopPropagation(), openPlans("bench"))}>
          {T.onPro}
        </button>
      );
    if (cell?.s === "locked" && coverOf(i, e, "rate")) return <Mu>{T.after}</Mu>;
    return engCell(i, e, "rate", full ? {} : { render: rateShort });
  };
  const cell = (k: string, r: SRow): ReactNode => {
    const { i, e } = r;
    if (k === "company") return <span className="cg3-cell"><Co i={i} /></span>;
    if (k === "role") {
      const fn = val(e, "function");
      return (
        <button type="button" className="t2-who" aria-haspopup="dialog" onClick={(ev) => (ev.stopPropagation(), acts.open(r))}>
          <Two a={titleShort(e)} b={fn ? <span className="t2-fn" style={{ background: FN_C[fn] ?? C.sand }}>{fn}</span> : null} />
        </button>
      );
    }
    if (k === "operator") return held(r);
    if (k === "start") return val(e, "start") ? monthWords(val(e, "start")) : engCell(i, e, "start");
    if (k === "end") return endCell(r);
    if (k === "hours") return engCell(i, e, "hours", { render: (v) => (/^\d/.test(v) && !/[a-z]/i.test(v) ? `${v}/wk` : v) });
    if (k === "rate") return rateCell(r);
    return seatCell(k, r, mineFn);
  };
  const cardOf = (r: SRow) => {
    const { i, e } = r;
    const nm = val(e, "operator");
    const what = whatOf(e);
    const rate = val(e, "rate");
    const hours = val(e, "hours");
    const facts = [rate ? rateShort(rate) : null, hours ? `${hours} hours a week` : null].filter(Boolean).join(", ");
    const [col, h, p]: [string, string, string | null] = e.yours
      ? [C.gold, going(e) ? `You are their ${what}` : `You were their ${what}`, facts]
      : isDemandRole(e)
        ? [C.gold, `Hiring a ${what}`, facts || null]
        : isEndedSeat(e)
          ? [C.rose, `Their ${what} role ended${inMonth(val(e, "end"))}`, nm ? `${nm} held the seat` : facts || null]
          : nm
            ? [C.mint, `${nm} is their ${what}`, facts || null]
            : [going(e) ? C.mint : C.blue, `They have a ${what}`, facts || null];
    return (
      <Card key={r.key} k={r.key} c={col} head={<Co i={i} s={34} />} h={h} p={p} open={() => acts.open(r)}>
        <SeatNext r={r} acts={acts} mine={mineFn} long />
      </Card>
    );
  };

  /* ----- the page ----- */
  /** What the Company window sets: not the tabs, the chips, Function or Your lists, which have their own buttons. */
  const coN = own ? 0 : activeCount({ ...t.filters, icp: false, fn: [], endedWithin: 0, hiredFn: [], hiredWithin: 0 });
  /** Your ideal client alone is said on its own button, which also takes it off. */
  const clearable = !!onSig || !!words || (!own && (coN > 0 || t.filters.fn.length > 0 || list === "unlocked" || list === "following"));
  const filtered = clearable || (!own && list === "ideal");
  const clear = () => {
    setSig("");
    t.setQuery("");
    if (t.tab !== "all" && t.tab !== "repeat") t.setTab("all");
    t.setFilters({ ...EMPTY_FILTERS, icp: false, endedWithin: tab === "ended" ? ENDED_MONTHS : 0 });
  };
  const lines: ToolLine[] = [
    { l: "Get alerts on this list", go: askSave },
    { l: "Compare your rate", go: () => c.openPage("rates") },
    { l: "See what they paid", go: () => (free ? openPlans("bench") : setTools({ tab: "enrich", run: "rate" })) },
    { l: "See when they ended", go: () => setTools({ tab: "enrich", run: "end" }) },
    { l: hasIcp ? "Change your ideal client" : "Set your ideal client", go: c.openProfile },
    { l: "See all tools", go: () => setTools({ tab: "enrich", run: null }) },
  ];
  const tabN: Record<SeatTab2, number | null> = { all: null, ended: say(t.facets.ended?.[ENDED_MONTHS], tab === "ended"), repeat: say(t.facets.tabs?.repeat, tab === "repeat"), mine: c.waiting ? null : yours.length };
  const verify = (vt: VerifyTarget) => {
    const r = every.find((x) => x.e.id === vt.engagementId);
    if (r) (setSeat(null), setClaim({ t: vt, r }));
  };
  const sortNow = t.sorts.some((x) => x.key === t.sort) ? t.sort : t.sorts[0]?.key;
  return (
    <VerifyHost open={verify}>
      <PageShell template="list" className="cg3 t2">
        <h1 className="sr-only">Seats</h1>
        <Top name="Seats" on={tab} set={setTab} face={face} setFace={setFace} tabs={SEAT_TABS.map((x) => ({ ...x, n: tabN[x.k] }))} />
        <Sigs
          list={SEAT_SIGS.filter((x) => !(free && x.k === "rate")).map((x) => ({ ...x, n: loading ? null : say(x.k === "hired" ? hiredN : sigN[x.k]), real: x.k === "hired" ? hiredN : sigN[x.k] })).filter((x) => loading || x.real > 0 || onSig === x.k)}
          on={onSig}
          set={pickSig}
          total={!loading && narrowed ? base.length : null}
        />
        <div className="cg3-filters">
          <Find q={t.query} set={t.setQuery} label="Search seats" />
          {!own && (
            <>
              <Many label="Function" of={[...FUNCTIONS]} on={t.filters.fn} set={(fn) => t.setFilters({ ...t.filters, fn })} />
              <button type="button" className={`cg3-f${coN ? " on" : ""}`} aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
                Company
                <svg viewBox="0 0 10 8" aria-hidden="true">
                  <path d="M0 0h10L5 8z" fill="currentColor" />
                </svg>
              </button>
              <One label={T.lists} of={SEAT_LISTS.filter((x) => x.k !== "ideal" || hasIcp)} on={list === "all" ? null : list} set={setList} />
            </>
          )}
          {clearable && (
            <button type="button" className="cg3-ln" onClick={clear}>
              {T.clear}
            </button>
          )}
          <span className="cg3-rt">
            <AddBtn l="Add a seat" go={() => c.openAdd({ mine: true })} />
            <ToolsMenu ask="Ask Merlin about these seats" vocab={{ myFn: mineFn, hasIcp }} onAsk={(plan, text) => (setOwn(false), askGo(c, plan, text))} lines={lines} />
            {face === "cards" ? !own && sortNow && <One<SortKey> always end label={T.sort} of={t.sorts.map((x) => ({ k: x.key, l: x.label }))} on={sortNow} set={(x) => t.setSort(x)} /> : <Columns heads={SEAT_HEADS} on={cols} set={setCols} />}
            {face === "table" && !own && <SaveView mine={mine} open={(v) => t.openView(v)} save={askSave} />}
          </span>
        </div>
        <div id="tp-results" tabIndex={-1} className="cg3-body">
          {loading && c.fullFailed ? (
            <ListFailed what="Seats" retry={c.fullFailed} />
          ) : loading ? (
            <Wait line="Loading seats" shape={face === "table" ? "table" : "cards"} />
          ) : !rows.length ? (
            <div className="cg3-empty" data-empty>
              <h2>{own && !yours.length ? "Add the seats you have held." : tab === "ended" && !filtered ? "No seat ended in the last 90 days." : "No seat matches these filters."}</h2>
              <button type="button" className="cg3-go" onClick={() => (own && !yours.length ? c.openAdd({ mine: true }) : filtered ? clear() : setTab("all"))}>
                {own && !yours.length ? "Add a seat" : filtered ? T.clear : "See all seats"}
              </button>
            </div>
          ) : face === "table" ? (
            <Table
              cls="t2-sts"
              name={SEAT_TABS.find((x) => x.k === tab)!.l}
              lead={LEAD}
              heads={heads}
              rows={rows}
              cell={cell}
              next={(r) => <SeatNext r={r} acts={acts} mine={mineFn} />}
              sorter={sorter}
              picked={pk.picked}
              pick={pk.pick}
              pickAll={(on) => pk.all(rows.map((r) => r.key), on)}
              open={acts.open}
              say={(r) => `the ${whatOf(r.e)} seat at ${coTitle(r.i)}`}
            />
          ) : (
            <div className="cg3-grid" data-n={Math.min(4, rows.length)}>
              {rows.map(cardOf)}
            </div>
          )}
          {!loading && listed.length > limit && (
            <div className="cg3-more">
              <button type="button" className="cg3-f" onClick={() => setLimit((x) => x + PAGE)}>
                Show {Math.min(PAGE, listed.length - limit)} more
              </button>
            </div>
          )}
        </div>
        {!loading && rows.length > 0 && (
          <div className="cg3-foot">
            <span role="status">{!narrowed && !sig ? `${plain(rows.length, "seat", "seats")} on this page` : rows.length < listed.length ? `${rows.length} of ${plain(listed.length, "seat", "seats")}` : plain(listed.length, "seat", "seats")}</span>
            {own && (
              <button type="button" className="cg3-ln" onClick={() => c.openSeats()}>
                Edit all your seats
              </button>
            )}
          </div>
        )}
        {picked.length > 0 && face === "table" && (
          <PickBar n={picked.length} onPipeline={() => void toPipeline()} onNotes={draft} onPass={() => setRefer(companiesOf(picked))} onOpen={picked.some((r) => r.i.c.hidden) ? () => setMore(true) : undefined} onClear={pk.clear} />
        )}

        {/* ----- what opens over the page, each in the middle of the screen ----- */}
        {seatRow && <SeatWin r={seatRow} acts={acts} mine={mineFn} cell={cell} rate={rateCell(seatRow, true)} onClose={() => setSeat(null)} />}
        {ask && <AskHolder i={ask.r.i} s={ask.s} onClose={() => setAsk(null)} />}
        {(step ?? notes[0]) && <StepSheet key={step ?? notes[0]} id={(step ?? notes[0])!} onClose={() => (step ? setStep(null) : setNotes((x) => x.slice(1)))} />}
        {claim && (
          <Win label={T.isYou} onClose={() => setClaim(null)} bare>
            <VerifyPanel
              t={claim.t}
              title={claim.t.named ? (val(claim.r.e, "operator") ?? T.noName) : T.noName}
              sub={`${whatOf(claim.r.e).replace(/^f/, "F")} at ${coTitle(claim.r.i)}${val(claim.r.e, "start") ? `, from ${monthWords(val(claim.r.e, "start"))}` : ""}`}
              from={claim.r.e.cells.operator?.s === "value" && claim.r.e.cells.operator.from === "records" ? "Merlin's own research" : (SOURCE_LABEL[claim.r.e.source] ?? claim.r.e.source).toLowerCase().replace(/^merlin/, "Merlin")}
              onBack={() => setClaim(null)}
              onMine={() => c.openSeats(claim.t.engagementId)}
              onAdd={() => (setClaim(null), c.openAdd({ companyId: claim.r.i.c.id, mode: "person", engagementId: claim.r.e.id }))}
            />
          </Win>
        )}
        {filtersOpen && (
          <Win label="Filters" onClose={() => setFiltersOpen(false)}>
            <h2>Filters</h2>
            <div className="t2-filters">
              <FilterPanel f={t.filters} setF={(f) => t.setFilters(f)} facets={t.facets} me={me} />
            </div>
          </Win>
        )}
        {tools && (
          <Win label="Tools" bare onClose={() => setTools(null)}>
            <ToolsPanel
              type="engagements"
              ctx={{ me: live, network: c.network, close: live.plan?.canClose ?? true }}
              tab={tools.tab}
              onTab={(x) => setTools({ tab: x, run: null })}
              run={tools.run}
              onRun={(run) => setTools({ tab: tools.tab, run })}
              rows={rows}
              picked={picked}
              onDo={onDo}
              onRunDone={(x) => (setTools(null), !cols.includes(x.col) && SEAT_HEADS.some((h) => h.k === x.col) && setCols([...cols, x.col]))}
              onClose={() => setTools(null)}
            />
          </Win>
        )}
        {more && (
          <Win label="Unlock the rows you picked" onClose={() => setMore(false)}>
            <h2>Unlock the rows you picked</h2>
            <SelectionBar type="engagements" rows={picked} onClear={() => (setMore(false), pk.clear())} onPipeline={() => (setMore(false), void toPipeline())} onNotes={() => (setMore(false), draft())} onPass={() => (setMore(false), setRefer(companiesOf(picked)))} onDone={() => setMore(false)} />
          </Win>
        )}
        {saveOpen && <SaveViewSheet defaultName={SEAT_TABS.find((x) => x.k === tab)!.l} emailOn={c.view.email} existing={existing} onSave={save} onClose={() => setSaveOpen(false)} />}
        {refer[0] && <PassSheet key={refer[0].c.id} company={refer[0].c.id} from="record" infos={c.infos} onClose={() => setRefer((x) => x.slice(1))} />}
      </PageShell>
    </VerifyHost>
  );
}

const PERSON_SAY: Record<string, (co: string) => string> = { "Hiring for the seat": () => "hired for this seat", "Reported to": () => "managed this seat", "Worked with": () => "worked with this seat" };
/** One seat, in the middle of the screen: what is on file about it, and everyone on it with the next step for each. */
function SeatWin({ r, acts, mine, cell, rate, onClose }: { r: SRow; acts: SeatActs; mine: string | null; cell: (k: string, r: SRow) => ReactNode; rate: ReactNode; onClose: () => void }) {
  const c = useApp();
  const { i, e } = r;
  const s = useMemo(() => lineOf(r, mine), [r, mine]);
  const byRecord = useKnownByRecord();
  const known = useKnown().known;
  const recs = useRecords(useMemo(() => (i.c.hidden ? [] : [i.c.id]), [i]));
  const [card, setCard] = useState<{ p: PersonRec; el: HTMLElement } | null>(null);
  const [write, setWrite] = useState<PersonRec | null>(null);
  const nm = val(e, "operator");
  const what = whatOf(e);
  const head = e.yours ? (going(e) ? `You are their ${what}` : `You were their ${what}`) : isDemandRole(e) ? `${i.c.hidden ? "This company" : i.c.name} is hiring a ${what}` : isEndedSeat(e) ? `Their ${what} role ended${inMonth(val(e, "end"))}` : nm ? `${nm} is their ${what}` : `They have a ${what}`;
  const holderK = s ? knownHolder(known, i, s) : null;
  const people: PeopleRow[] = e.people.map((p) => ({ key: p.id, i, p, e, k: byRecord.get(p.id) ?? null }));
  const tile = (l: string, v: ReactNode) => (
    <span>
      <small>{l}</small>
      <b>{v}</b>
    </span>
  );
  const inContacts = (k: { marks?: Parameters<typeof SourceLogo>[0]["marks"] } | null) =>
    k ? (
      <span className="t2-know">
        {T.contacts} <SourceLogo marks={k.marks ?? []} size={14} />
      </span>
    ) : null;
  return (
    <Win label={head} onClose={onClose}>
      <Co i={i} s={40} />
      <h2>{head}</h2>
      <div className="t2-fx">
        {tile("Started", cell("start", r))}
        {isDemandRole(e) ? tile("Job posting", engCell(i, e, "posting")) : tile("Ended", cell("end", r))}
        {tile("Hours", engCell(i, e, "hours", { render: (v) => (/^\d/.test(v) && !/[a-z]/i.test(v) ? `${v} a week` : v) }))}
        {tile("Rate", rate)}
        {tile("Why they hired", engCell(i, e, "reason"))}
        {tile("Seat type", engCell(i, e, "type"))}
      </div>
      <h3>People on this seat</h3>
      <div className="t2-prs">
        <div className="t2-pr">
          <span className="t2-who">
            {e.yours ? <Av name={c.me.name} s={34} you id={c.me.id} /> : nm ? <Av name={nm} s={34} pic={picOf(i, nm)} /> : <Lock s={34} />}
            <Two a={e.yours ? "You" : nm ?? (noName(e) ? T.noName : <HeldBy e={e} cover={coverOf(i, e, "operator")} />)} b={inContacts(holderK) ?? (isEndedSeat(e) ? "Held the seat" : isDemandRole(e) ? "The role is still open" : "Holds the seat")} />
          </span>
          <SeatNext r={r} acts={acts} mine={mine} inWindow />
        </div>
        {people.map((x) => {
          const n = nameOf(x);
          const rel = x.p!.cells.relationship?.s === "value" ? x.p!.cells.relationship.v : null;
          const does = rel ? (PERSON_SAY[rel]?.(coTitle(i)) ?? rel.toLowerCase()) : null;
          return (
            <div key={x.key} className="t2-pr">
              {n ? (
                <button type="button" className="t2-who" aria-haspopup="dialog" onClick={(ev) => setCard({ p: x.p!, el: ev.currentTarget })}>
                  <Av name={n} s={34} />
                  <Two a={n} b={<>{[titleOf(x), does].filter(Boolean).join(", ")} {inContacts(x.k && !x.k.away ? x.k : null)}</>} />
                </button>
              ) : i.c.hidden || personCoverOf(i, e, x.p!, "name") ? (
                <span className="t2-who">
                  <Lock s={34} />
                  <Two a={T.hiddenName} b={does ? does.replace(/^./, (y) => y.toUpperCase()) : T.hiddenSub} />
                </span>
              ) : (
                <NameAndTitle i={i} e={e} p={x.p!} />
              )}
              {/* A locked company has one button to unlock it, on the seat's own row. */}
              {!(i.c.hidden && !e.yours) && <PersonNext r={x} via={viaOf(x, recs.get(i.c.id))} acts={{ write: (y) => setWrite(y.p!), ask: () => acts.step(r), open: (y, el) => setCard({ p: y.p!, el }) }} />}
            </div>
          );
        })}
      </div>
      <button type="button" className="cg3-f t2-lime" aria-label="Add a person, plus 1 credit" onClick={() => (onClose(), c.openAdd({ companyId: i.c.id, mode: "person", engagementId: e.id }))}>
        +1 Add a person
      </button>
      {card && <PersonCard at={card.el} r={refTo(i, card.p, byRecord.get(card.p.id) ?? null)} onClose={() => setCard(null)} />}
      {write && <WriteTo r={refTo(i, write, byRecord.get(write.id) ?? null)} onClose={() => setWrite(null)} onNone={() => setWrite(null)} />}
    </Win>
  );
}
