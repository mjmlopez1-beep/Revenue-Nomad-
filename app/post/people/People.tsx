"use client";

import { CreditButton } from "../CreditButton";
import { clientOf, dealOf, pastTarget } from "../ui3/dealState";
import { NextStepSheet } from "../ui3/NextStep";
import { useRecord } from "../ui3/recordStore";
import { knownPartWords, peopleWords } from "@/lib/countRules";
import { PageShell } from "../ui3/frames";

/**
 * People (People.dc.html, Data / People in the new look): the people at companies that hire
 * fractionals, on the Stage 1 workbench (workbench/Workbench.tsx, ToolsPanel, SelectionBar,
 * RunConfig), with four views: Decision makers, Hired a fractional, People I know, All.
 *
 *   Columns    Name and title (one purchase), Company, Relationship (free), How you know them,
 *              Email, Phone and Public profile (1 credit each, after the name), Last touch, In
 *              pipeline. The locks are the table's own cells (Tables.tsx), so a click spends as
 *              there: one purchase, the question first where the app asks. A bulk run is one
 *              quote, one confirm, one button (SelectionBar, RunConfig).
 *   Names      a click on a name opens the person bubble (PersonBubble.tsx).
 *   Sources    each independent (the owner's decision): Google, the LinkedIn connections file, a
 *              contacts CSV (network/ConnectPanel.tsx). "People I know" is everyone the member
 *              brought in at a company on Merlin (lib/paths knownView), merged with Merlin's own
 *              record of them where one matches precisely; their own words for those Merlin holds
 *              no record of.
 *   First visit  Merlin's people are here, locked; People I know shows the connect step inline
 *              with four rows labelled Example (never counted, never sent, nothing to press).
 *
 * No export anywhere: members cannot export data from Merlin. A phone gets the card list.
 */
import { HowThis } from "../HowThis";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMore, usePlace, usePlaceSet } from "../../ui/place";
import { lockedKnowWords, type KnownPersonView } from "@/lib/paths/types";
import { STAGE_WORDS } from "@/lib/pipeline";
import { buyerNoteMove, moveSent } from "@/lib/moves";
import { IconSearch, IconX, useToast } from "../../ui/shared";
import { SlackConnect } from "../../ui/SlackConnect";
import { CardList } from "../Cards";
import { SaveViewSheet } from "../Hunt";
import { NoteSheet } from "../MoveNote";
import { PassSheet } from "../PeerSheets";
import { useLayout } from "../hooks";
import { CompanyName, NameAndTitle, None } from "../Tables";
import { absolutePlace, applyFilters, criteriaOf, EMPTY_FILTERS, icpEmpty, icpSourceWords, rowsFor, withIcpSpelled, type CoInfo, type Filters, type Row } from "../model";
import { SidePanel, YourEmail, useUi } from "../ui";
import { useAddThem } from "../ui3/AddConfirm";
import { planKind } from "../display";
import { planPrice } from "../price";
import { CAPPED_SHORT, COMPANY_SAY, cappedCount } from "@/lib/priceWords";
import { asAsk, markAsSent, pipelineAct, usePipeline } from "../pipelineStore";
import { firstOf, ownOf } from "../firstVisit";
import { PersonBubble, dayWords, shownPerson, srcLine, useKnownByRecord } from "../PersonBubble";
import { PersonCard } from "../ui3/PersonCard";
import { ConnectPanel, warmTone, warmWord, whyUnder, type SourceKey } from "../network/ConnectPanel";
import { useKnown, usePaths } from "../network/usePaths";
import { openWay } from "../network/useWays";
import { stripGone, useApp } from "../shell/pages";
import { stepDoneWord, stepOf } from "../journey";
import { Workbench } from "../workbench/Workbench";
import { useWorkbenchSort, type ExtraSorts } from "../workbench/useWorkbenchSort";
import { ToolsPanel } from "../workbench/ToolsPanel";
import { SelectionBar } from "../workbench/SelectionBar";
import { StatusLine } from "../workbench/StatusLine";
import { profileLink } from "../workbench/cells";
import { fillRate, visibleColumns, type ColumnDef } from "../workbench/columns";
import type { ToolDo, ToolTab } from "../workbench/tools";
import {
  CHIPS, EXAMPLE_PEOPLE, PEOPLE_SORTS, PEOPLE_VIEWS, SCOPE_WORDS, emailChip, emailOnFile, factPlace, yourEmail, hayOf, peopleStripWords, inView, knows, nameOf, ownFill, ownRows, passesChips, scopeWords, sortPeople, titleOf, withKnown,
  type Chip, type PeopleRow, type PeopleScope, type PeopleView,
} from "./peopleModel";
import { Count, ListFailed, ListLoading, countText } from "../loadState";
import { peopleStart, peopleStarted } from "./start";

const WARM_RANK: Record<string, number> = { Hot: 4, Warm: 3, Fading: 2, Cold: 1 };
import "../workbench/workbench.css";
import "./people.css";

const PAGE = 50;
/** The columns People shows before the member picks, in the mockup's order (the name leads). */
const COLS_ALL = ["name", "company", "relationship", "know", "email", "phone", "linkedin", "last", "pipe"];
const COLS_KNOWN = ["name", "company", "know", "last", "pipe", "relationship", "email", "phone", "linkedin"];
const SLIM_OUT = new Set(["phone", "linkedin", "last"]);
type Scope = PeopleScope;
type Side = "tools" | "step" | "none";
const n = (x: number) => x.toLocaleString("en-US");

/** The member's own people as the Merlin rows they matched, else their own rows. */
function usePeopleRows(infos: CoInfo[], known: KnownPersonView[] | undefined) {
  const byRecord = useKnownByRecord();
  return useMemo(() => {
    const base = rowsFor("people", infos);
    const rows = withKnown(base, byRecord);
    const records = new Set(base.map((r) => r.p!.id));
    const byId = new Map(infos.map((i) => [i.c.id, i]));
    return { rows, own: ownRows(known ?? [], byId, records) };
  }, [infos, known, byRecord]);
}

export function PeoplePage() {
  const c = useApp();
  // The network step's place on the journey (journey.ts, the one source of every step number), or null when it is left out.
  const netStep = stepOf(c.start.journey, "network");
  const ui = useUi();
  const addThem = useAddThem();
  const toast = useToast();
  const layout = useLayout();
  const live = ui.me;
  const me = c.me;
  const t = c.table;
  const hasIcp = !icpEmpty(me.icp);
  const known = useKnown();
  // Loading, error, empty and ready kept apart (trust audit, 2026-12-04): until the whole table is here, no count and no
  // "No one matches"; until who the member knows is here, nothing counted from it.
  const tableLoading = c.waiting;
  const tableFailed = c.fullFailed;
  const knownLoading = !known.known && !known.off && !known.failed;
  const { view: paths } = usePaths();
  const { view: pipeline } = usePipeline();
  const startAt = useRef(peopleStart());
  useEffect(peopleStarted, []);
  // Read once, when the page opens: bringing someone in here moves the strip on, it doesn't end the first visit.
  const [first] = useState(() => firstOf("people", ownOf("people", me)).first);
  const [view, setView] = usePlace<PeopleView>("ppl.view", startAt.current?.view ?? "dm", { home: "dm" });
  const [scope, setScope] = usePlace<Scope>("ppl.scope", first && hasIcp ? "ideal" : "all");
  const [chips, setChips] = usePlaceSet<Chip>("ppl.chips");
  const [fOpen, setFOpen] = useState(false);
  const [q, setQ] = usePlace<string>("ppl.q", "");
  const [sort, setSort] = usePlace<number>("ppl.sort", 0);
  const [slim, setSlim] = usePlace<boolean>("ppl.slim", false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const sources = known.known?.sources ?? null;
  const hasSources = !!me.started?.network || !!(sources && (sources.google || sources.linkedin !== null || sources.csv !== null));
  // The Tools panel is closed until the member opens it (owner, production audit 2026-12-07); the network step still opens first when it is asked for.
  const [side, setSideRaw] = useState<Side>(startAt.current?.step || (first && !hasSources) ? "step" : "none");
  // A side panel the member opened takes focus; the one the page starts with leaves focus where it is.
  const sideAsked = useRef(false);
  const setSide = (s: Side) => ((sideAsked.current = true), setSideRaw(s));
  const [src, setSrc] = useState<SourceKey>("google");
  const [toolsTab, setToolsTab] = useState<ToolTab>("enrich");
  const [run, setRun] = useState<string | null>(null);
  const [who, setWho] = useState<{ key: string; el: HTMLElement } | null>(null);
  const [notes, setNotes] = useState<PeopleRow[]>([]);
  const noteRec = useRecord(notes[0]?.i.c.id);
  const pipe = usePipeline(false).view;
  const [passes, setPasses] = useState<CoInfo[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [alerted, setAlerted] = useState(false);
  const [stripOff, setStripOff] = useState(-1);
  const [msg, setMsg] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<{ label: string; filled: number; of: number; spent: number } | null>(null);

  // Brought in on this page: the member's view says so (Getting started's step 3, the rail's card).
  const hadSources = useRef(hasSources);
  useEffect(() => {
    if (hasSources && !hadSources.current) void c.refresh();
    hadSources.current = hasSources;
  }, [hasSources, c]);

  /* ----- the rows ----- */
  const { rows: merlin, own } = usePeopleRows(c.infos, known.known?.people);
  const pipeIds = useMemo(() => new Set((pipeline?.entries ?? []).filter((e) => e.stage !== "lost" && e.stage !== "notnow").map((e) => e.company)), [pipeline]);
  const stageOf = useMemo(() => new Map((pipeline?.entries ?? []).map((e) => [e.company, STAGE_WORDS[e.stage]])), [pipeline]);
  const ways = (id: string) => paths?.counts[id]?.n ?? 0;
  const eff: Filters = useMemo(() => ({ ...(t.filters ?? EMPTY_FILTERS), icp: scope === "ideal" && hasIcp }), [t.filters, scope, hasIcp]);
  const scoped = useMemo(() => {
    const keep = new Set(applyFilters(merlin, eff, t.tab, "", me).rows.map((r) => r.key));
    const m = merlin.filter((r) => keep.has(r.key) && (scope !== "pipe" || pipeIds.has(r.i.c.id)));
    const cos = new Set(m.map((r) => r.i.c.id));
    // The member's own people go where their company is in this list.
    const o = own.filter((r) => (scope === "all" ? true : scope === "pipe" ? pipeIds.has(r.i.c.id) : cos.has(r.i.c.id) || applyFilters(rowsFor("companies", [r.i]), eff, "all", "", me).rows.length > 0));
    return [...m, ...o];
  }, [merlin, own, eff, t.tab, me, scope, pipeIds]);
  const aside = chips.has("aside");
  const words = q.trim().toLowerCase();
  /** Every filter on, by its name: the chips and the search (the list in use is said apart, by its own name). */
  const filterNames = [...CHIPS.filter((x) => chips.has(x.key) && x.key !== "aside").map((x) => x.label), ...(words ? [`"${q.trim()}"`] : [])];
  const counts = useMemo(() => {
    const out = { dm: 0, hired: 0, known: 0, all: 0 } as Record<PeopleView, number>;
    for (const r of scoped) for (const v of PEOPLE_VIEWS) if (inView(r, v.key, false)) out[v.key]++;
    return out;
  }, [scoped]);
  /** A view's count once its answer is here, else null (a skeleton): Everyone and People I know also wait for who the member knows. */
  const countFor = (v: PeopleView): number | null => (tableLoading || (knownLoading && (v === "all" || v === "known")) ? null : counts[v]);
  /** This view's rows are still on their way. */
  const listLoading = tableLoading || (knownLoading && (view === "all" || view === "known"));
  const listed = useMemo(
    () => sortPeople(scoped.filter((r) => inView(r, view, aside) && passesChips(r, chips, { pipe: pipeIds }) && (!words || hayOf(r).includes(words))), sort, ways),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped, view, aside, chips, pipeIds, words, sort, paths],
  );
  /** The emails in this view: how many cost credits to open, or how many are the member's own (free). A real count, never a guess at what a find could turn up. */
  const emails = useMemo(() => emailChip(listed), [listed]);
  /* ----- the columns ----- */
  const order = view === "known" ? COLS_KNOWN : COLS_ALL;
  const reg = visibleColumns("people", order);
  const cols: ColumnDef[] = order
    .filter((id) => !(slim && SLIM_OUT.has(id)))
    .map((id) => reg.find((x) => x.id === id))
    .filter((x): x is ColumnDef => !!x)
    .map((col) =>
      col.id === "know" || col.id === "last" || col.id === "pipe"
        ? { ...col, fill: (r: Row) => (ownFill(col.id as "know", [r as PeopleRow], pipeIds).filled ? "value" : "empty") }
        : col.id === "email" || col.id === "linkedin"
          ? { ...col, fill: (r: Row) => ((col.id === "email" ? yourEmail(r as PeopleRow) : (r as PeopleRow).own && (r as PeopleRow).k?.profile) ? "value" : col.fill(r)) }
        : col.id === "name"
          ? { ...col, fill: (r: Row) => ((r as PeopleRow).own ? "value" : col.fill(r)) }
          : col.id === "company"
          ? { ...col, label: "Company" }
          : col,
    );

  // Every column sorts from its header, by what the row shows (the member's own people by their own words); the Sort button clears it.
  const pplSorts: ExtraSorts = useMemo(() => {
    // Rows with none in view still read differently ("Unlock", "+ Add", a dash): they sort by that, so a click always does what its header says.
    const place = (x: "email" | "phone") => (r: Row) => -factPlace(r as PeopleRow, x);
    const ofP = (x: string) => (r: Row) => (r.p?.cells[x]?.s === "value" ? r.p.cells[x].v : null);
    return {
      name: { get: (r) => nameOf(r as PeopleRow) },
      know: {
        kind: "number",
        get: (r) => {
          const pr = r as PeopleRow;
          if (knows(pr)) return 100 + (WARM_RANK[pr.k!.warmth ?? "Cold"] ?? 1);
          const w = paths?.counts[r.i.c.id]?.n ?? 0;
          return w && !r.i.c.hidden ? w : null;
        },
      },
      last: { kind: "date", get: (r) => (knows(r as PeopleRow) ? (r as PeopleRow).k!.last ?? null : null) },
      pipe: { get: (r) => stageOf.get(r.i.c.id) ?? null },
      email: { get: (r) => yourEmail(r as PeopleRow) ?? ofP("email")(r), blank: place("email") },
      // Every one on file reads "Public profile", so the address under it is no order anyone can see.
      linkedin: { kind: "number", get: (r) => factPlace(r as PeopleRow, "linkedin"), says: { desc: "on file first", asc: "missing first" } },
      phone: { get: ofP("phone"), blank: place("phone") },
      relationship: { get: ofP("relationship") },
    };
  }, [paths, stageOf]);
  const colSort = useWorkbenchSort(listed, cols, `people.${view}`, pplSorts);
  const [limit, setLimit] = useMore("ppl.rows", `${view}|${scope}|${[...chips].join()}|${words}|${sort}`, PAGE);
  const shown = colSort.rows.slice(0, limit);
  useEffect(() => {
    setSelected(new Set());
    setWho(null);
  }, [view, scope, chips, words, sort]);
  const examples = first && !hasSources && view === "known" && !aside;
  const pickedRows = shown.filter((r) => selected.has(r.key));

  /* ----- the bubble ----- */
  const rowByKey = useMemo(() => new Map(listed.map((r) => [r.key, r])), [listed]);
  const openWho = (r: Row, el?: HTMLElement | null) => {
    const anchor = el ?? (document.querySelector(`tr[data-row="${CSS.escape(r.key)}"] .ppl-name`) as HTMLElement | null) ?? (document.querySelector(`tr[data-row="${CSS.escape(r.key)}"]`) as HTMLElement | null);
    if (!anchor) return;
    setWho((w) => (w?.key === r.key ? null : { key: r.key, el: anchor }));
  };
  const whoRow = who ? rowByKey.get(who.key) ?? null : null;
  // What Add them adds: the same input opens the confirm sheet and words the button, so its total is the sheet's.
  const addIn = (r: PeopleRow) => ({ companyId: r.i.c.id, company: r.i.c.name, own: !!r.i.c.added || r.i.engs.some((e) => e.yours), name: nameOf(r), title: titleOf(r), known: r.k, knownKey: r.k?.key ?? null, rec: r.own ? null : (r.p ?? null) });

  /* ----- actions ----- */
  const say = (m: string, err = false) => (setMsg(m), toast(m, err));
  const companiesOf = (rows: PeopleRow[]) => {
    const seen = new Set<string>();
    return rows.map((r) => r.i).filter((i) => !seen.has(i.c.id) && (seen.add(i.c.id), true));
  };
  const toPipeline = async (rows: PeopleRow[]) => {
    if (!rows.length) return say("Tick some rows first, then add them to your pipeline.");
    const cos = companiesOf(rows);
    const open = cos.filter((i) => !i.c.hidden && !pipeIds.has(i.c.id));
    if (!open.length) return say(cos.some((i) => i.c.hidden) ? "Open the company first. Then it can go in your pipeline." : "Those companies are already in your pipeline.");
    const r = await pipelineAct({ type: "pipeline.add", companyIds: open.map((i) => i.c.id) });
    say(r.message || `${n(open.length)} ${open.length === 1 ? "company" : "companies"} added to your pipeline as targets.`, !r.ok);
  };
  const draft = (rows: PeopleRow[]) => {
    if (!rows.length) return say("Tick some rows first, then draft notes to them.");
    const named = rows.filter((r) => !r.own && r.p && shownPerson(r.p) && !r.i.c.hidden);
    if (!named.length) return say("Open a name first. Merlin drafts notes only to people you can see.", true);
    if (named.length < rows.length) toast(`${n(rows.length - named.length)} left out: their name isn't open, or Merlin holds no record of them.`);
    setNotes(named);
  };
  const pass = (rows: PeopleRow[]) => {
    const cos = companiesOf(rows);
    if (!cos.length) return say("Tick some rows first.");
    setPasses(cos);
  };
  const herePlace = absolutePlace({ t: "people", v: t.tab, s: null, f: eff, q: "" });
  const savedHere = (me.savedViews ?? []).find((v) => v.place === herePlace) ?? null;
  const listName = scope === "ideal" ? "People at your ideal client" : PEOPLE_VIEWS.find((v) => v.key === view)!.label;
  const saveList = async (name: string, email: boolean) => {
    const r = await ui.act(
      { type: "savedView", op: "save", name, email, place: herePlace, criteria: criteriaOf(withIcpSpelled(eff, me.icp), null), list: { kind: "people", alert: { on: email, email, slack: email } } },
      { quiet: true },
    );
    if (!r.ok) return false;
    toast(r.message || "Saved.");
    setAlerted(true);
    return true;
  };
  const openStep = (s?: SourceKey) => {
    if (s) setSrc(s);
    setSide("step");
    setRun(null);
  };
  const onDo = (d: ToolDo) => {
    if (d.kind === "run") return setRun(d.col);
    if (d.kind === "connect") return openStep(d.source);
    if (d.kind === "scope") return setScope(d.scope);
    if (d.kind === "agent") return c.openPage("agent");
    if (d.kind === "type") return t.setRecordType(d.type);
    if (d.kind === "alert") {
      if (d.trigger === "leader" && live.plan?.tier === "free") return say("Watching for a new decision maker is on Pro. Save the list now and its weekly email still comes.");
      return setSaveOpen(true);
    }
    if (d.kind !== "action") return;
    if (d.action === "pipeline") return void toPipeline(pickedRows);
    if (d.action === "notes") return draft(pickedRows);
    if (d.action === "pass") return pass(pickedRows);
  };
  const runDone = (x: { col: string; scope: Row[]; done: number; spent: number }) => {
    const def = cols.find((k) => k.id === x.col) ?? reg.find((k) => k.id === x.col);
    if (def) {
      const f = fillRate({ ...def, counts: "value" }, x.scope);
      setLastRun({ label: def.label, filled: f.filled, of: f.of, spent: x.spent });
    }
    setRun(null);
  };

  /* ----- the cells People draws itself ----- */
  const knowCell = (r: PeopleRow) => {
    if (r.k?.away)
      return (
        <span className="tp-stack">
          <span className="ppl-muted">Set aside</span>
          <span className="tp-stack-sub">Not a relationship</span>
        </span>
      );
    if (knows(r))
      return (
        <span className="tp-stack">
          <span className={`ppl-warm ppl-warm-${warmTone(r.k!.warmth)}`}>{warmWord(r.k!.warmth)}</span>
          {whyUnder(r.k!.warmth, r.k!.why) && (
            <span className="tp-stack-sub" title={srcLine(r.k!.src)}>
              {r.k!.why}
            </span>
          )}
        </span>
      );
    if (!hasSources) return <span className="ppl-muted">Not brought in yet</span>;
    const w = ways(r.i.c.id);
    if (w && !r.i.c.hidden)
      return (
        <button type="button" className="ppl-link" onClick={(e) => (e.stopPropagation(), openWay(r.i.c.id))}>
          <span>{w === 1 ? "1 way in" : `${n(w)} ways in`}</span>
          <span className="tp-stack-sub">Through contacts and connections</span>
        </button>
      );
    return (
      <span className="tp-stack">
        <span className="ppl-muted">No one you know yet</span>
      </span>
    );
  };
  const nameCell = (r: PeopleRow) => {
    const nm = nameOf(r);
    if (nm)
      return (
        <button type="button" className="ppl-name" aria-haspopup="dialog" aria-expanded={who?.key === r.key} onClick={(e) => (e.stopPropagation(), openWho(r, e.currentTarget))}>
          <span className="ppl-name-t">{nm}</span>
          <span className="ppl-name-s">
            {titleOf(r) ?? ""}
            {r.own && <span className="ppl-yours">Yours</span>}
          </span>
        </button>
      );
    // The price by the member's plan (price.ts): the trial and Free open a company's people with it; billing off, 1 credit after it.
    if (r.i.c.hidden) {
      const pr = planPrice(live, "person", { companyOpen: false });
      return (
        <span className="tp-stack ppl-wait">
          <span className="ppl-muted">{pr.capped ? "Opens with the company" : pr.free ? "Opens free with the company" : planKind(live) === "free" ? "Opens with the company" : pr.tag}</span>
          <span className="tp-stack-sub">{pr.capped ? CAPPED_SHORT : pr.free ? (live.proOpens ? "Free to open on your trial" : "Free on your plan") : planKind(live) === "free" ? `Unlock it for ${COMPANY_SAY}` : "Then name and title: 1 credit"}</span>
        </span>
      );
    }
    const pr = planPrice(live, "person");
    return (
      <span className="tp-stack ppl-locked">
        <NameAndTitle i={r.i} e={r.e} p={r.p!} />
        <span className="tp-stack-sub">{pr.free ? pr.tag : `Name and title: ${pr.tag}`}</span>
      </span>
    );
  };
  // The row opens the person. The company's name is its own tap, to the company.
  const coName = (r: PeopleRow) => <CompanyName i={r.i} following={r.i.c.following} link />;
  const cell = (id: string, row: Row) => {
    const r = row as PeopleRow;
    if (id === "name") return nameCell(r);
    if (id === "know") return knowCell(r);
    if (id === "last")
      return knows(r) && r.k!.last ? (
        <span className="tp-stack">
          <span>{dayWords(r.k!.last)}</span>
          {r.k!.lastKind && <span className="tp-stack-sub">{r.k!.lastKind}</span>}
        </span>
      ) : (
        <span className="ppl-muted">None yet</span>
      );
    if (id === "pipe") {
      const st = stageOf.get(r.i.c.id);
      if (st)
        return (
          <button type="button" className="ppl-stage" onClick={(e) => (e.stopPropagation(), c.openPage("pipeline"))}>
            {st}
          </button>
        );
      if (r.i.c.hidden) return <None title="Open the company first. Then it can go in your pipeline." />;
      return (
        <button type="button" className="ppl-add" aria-label={`Add ${r.i.c.name} to your pipeline as a target`} onClick={(e) => (e.stopPropagation(), void toPipeline([r]))}>
          Add
        </button>
      );
    }
    // An address they brought themselves shows on Merlin's record of the person too.
    const mail = id === "email" ? yourEmail(r) : null;
    if (mail) return <YourEmail v={mail} />;
    if (id === "company") return coName(r);
    if (!r.own) return undefined;
    // The member's own people: their own words, nothing to unlock.
    if (id === "linkedin") return r.k?.profile ? profileLink(r.k.profile) : <None title="Not on file" />;
    return <None title="Merlin holds no record of them yet" />;
  };

  /* ----- the first visit ----- */
  const stage = hasSources ? 1 : 0;
  const stripKey = ["people", "people-known"][stage];
  const showStrip = first && stripOff !== stage && !stripGone(c, stripKey);
  // Merlin's one count (lib/countRules.ts), as Warm Paths, Home and Settings say it: those at locked companies too.
  const knownN = known.known?.count?.known ?? (known.known?.people ?? []).filter((p) => !p.away && p.company).length;
  // Someone from the member's own files at a locked company: a count only, never which (lib/paths/types.ts fromFile).
  const lockedLine = view === "known" && !aside ? lockedKnowWords(known.known?.locked ?? 0) : null;
  // Everyone the member knows at a company on Merlin (the number Home, the menu and My Network show), when this list is a part of it.
  const knownAll = known.known?.count ?? null;
  const knownOf = knownAll && !knownLoading && !tableLoading && counts.known < knownAll.known ? knownAll.known : null;
  const partLine = view === "known" && !aside && knownAll && knownOf !== null ? knownPartWords(counts.known, knownAll) : null;
  const lockedNote = lockedLine || partLine ? (
    <p className="ppl-locked" role="note" data-known-part={partLine ? "1" : undefined}>
      <span>
        {partLine ? `${partLine} ` : `${lockedLine} `}
        {lockedLine || partLine?.includes("locked") ? "Each one names its company and your contact once it is open." : ""}
      </span>
      <button type="button" className="tp-flink" onClick={() => c.openPage("find")}>
        Find a company by its name
      </button>
    </p>
  ) : null;
  const opensUsed = live.proOpens ? live.proOpens.of - live.proOpens.left : null;
  const status =
    msg ??
    (first && opensUsed !== null
      ? // The trial: a company's people open free with it (price.ts), so no "1 credit" here; at the cap, the one answer (P12).
        live.proOpens!.left > 0
        ? `${opensUsed} of ${live.proOpens!.of} free company opens used today. A company's people open free with it.`
        : cappedCount(live.proOpens!.of)
      : null);

  const bubble =
    whoRow && who && c.me.ui3 && (whoRow.p || whoRow.k) ? (
      // The new design: a name opens the one person card, as on every other page.
      <PersonCard at={who.el} r={{ companyId: whoRow.i.c.id, recordId: whoRow.p?.id ?? whoRow.k?.record ?? null, knownKey: whoRow.k?.key ?? null, ...(whoRow.k && !whoRow.p ? { label: whoRow.k.name, named: true } : {}) }} onClose={() => setWho(null)} />
    ) : whoRow && who ? (
      <PersonBubble
        anchor={who.el}
        i={whoRow.i}
        p={whoRow.own ? null : whoRow.p ?? null}
        e={whoRow.e ?? null}
        known={whoRow.k}
        onClose={() => setWho(null)}
        stage={stageOf.get(whoRow.i.c.id) ?? null}
        onAddPipeline={clientOf(c.me, whoRow.i.c.id) ? undefined : () => void toPipeline([whoRow])}
        onPipeline={() => c.openPage("pipeline")}
        onDraft={!whoRow.own && whoRow.p && shownPerson(whoRow.p) ? () => (setWho(null), setNotes([whoRow])) : undefined}
        onConnect={!hasSources ? () => (setWho(null), openStep()) : undefined}
        onAdd={
          addThem.junk(addIn(whoRow))
            ? undefined
            : () => (
                setWho(null),
                addThem.open(addIn(whoRow))
              )
        }
        addWords={addThem.words(addIn(whoRow))}
      />
    ) : null;

  /**
   * Nobody to list: said in words, with the way out ("Show everyone again"). The same on a phone as on a wide screen
   * (audit 2026-12-09: a phone showed "0 people" over a blank page). A phone has no list tabs under the table, so it
   * points at the View menu above.
   */
  const otherList = layout === "phone" ? "Pick another view above, or show everyone." : "Pick another list below.";
  const emptyList = (
    <div className="wb-empty-list">
      <strong>{aside ? "Nothing is set aside." : "No one matches."}</strong>{" "}
      {aside
        ? "People you mark as not a relationship wait here, with an undo."
        : words
          ? "No name, company or title matches that."
          : view === "known"
            ? hasSources
              ? layout === "phone"
                ? "Nobody you know is at a company in this list yet. Show everyone to see them all."
                : "Nobody you know is at a company in this list yet. Try All people below."
              : "Connect your network, and the people you know show here."
            : filterNames.length
              ? `Clear the filters, or ${otherList[0].toLowerCase()}${otherList.slice(1)}`
              : `No one in ${SCOPE_WORDS[scope]} fits this view yet. ${otherList}`}
      <button type="button" className="tp-flink" onClick={() => (setChips(new Set()), setQ(""), setScope("all"))}>
        Show everyone again
      </button>
    </div>
  );

  /* The sheets the list opens (a note, a referral, Save as alert). One block for both layouts: the phone once left it out, so Draft a note and the bulk bar did nothing there (button audit #3, #4). */
  const sheets = (
    <>
      {saveOpen && <SaveViewSheet defaultName={listName} emailOn={c.view.email} existing={savedHere} onSave={saveList} onClose={() => setSaveOpen(false)} />}
      {notes[0] &&
        (() => {
          const r = notes[0];
          // Something went out to this company already: its deal's next step, never a first note again.
          if (pastTarget(dealOf(pipe?.entries, r.i.c.id))) return <NextStepSheet key={r.key} id={r.i.c.id} rec={noteRec} onClose={() => setNotes((x) => x.slice(1))} />;
          const rel = r.p!.cells.relationship;
          const move = buyerNoteMove(r.i.c, { p: r.p!, e: r.e ?? null, rel: rel?.s === "value" ? rel.v : null }, live);
          const next = () => setNotes((x) => x.slice(1));
          const sent = (help?: boolean) => void markAsSent(toast, { type: "pipeline.sent", companyId: r.i.c.id, from: "record", ...moveSent(move), ...asAsk(help) });
          return <NoteSheet key={r.key} m={move} row={{ id: r.i.c.id, kinds: [], lines: [] }} me={live} onClose={next} onSent={(_ch, help) => (sent(help), next())} onClaude={next} sentLabel={notes.length > 1 ? `Mark as sent, next of ${notes.length}` : "Mark as sent"} />;
        })()}
      {passes[0] && <PassSheet key={passes[0].c.id} company={passes[0].c.id} from="record" infos={c.infos} onClose={() => setPasses((p) => p.slice(1))} />}
    </>
  );

  /* ----- the phone: the card list ----- */
  if (layout === "phone")
    return (
      <PageShell template="list" legacy className="wb-host">
        <div className="wb wb-phone pp ppl-phone">
          <h1 className="lt-title lt-title-own">People<span className="sr-only">: {listName}</span></h1>
          <div className="wb-phone-bar">
            <label className="wb-phone-view">
              <span>View</span>
              <select value={view} onChange={(e) => setView(e.target.value as PeopleView)}>
                {PEOPLE_VIEWS.map((v) => (
                  <option key={v.key} value={v.key}>
                    {v.label} · {countText(countFor(v.key))}
                    {v.key === "known" && knownOf !== null ? ` of ${knownOf.toLocaleString("en-US")}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <span className="wb-phone-n num">{listLoading ? "Loading people" : `${n(listed.length)} people`}</span>
          </div>
          {lockedNote}
          {view === "known" && !hasSources ? (
            <ConnectPanel variant="inline" start={src} step={first ? netStep : null} onSeeKnown={() => setView("known")} onNext={() => t.setRecordType("companies")} />
          ) : (
            <>
              {listLoading && tableFailed ? <ListFailed what="People" retry={tableFailed} /> : listLoading ? <ListLoading line="Loading people" rows={3} shape="list" /> : !listed.length ? (
                <>
                  {emptyList}
                  {/* The same way forward a wide screen shows beside its table: bring in who you know. */}
                  {!hasSources && !aside && <ConnectPanel variant="inline" start={src} step={first ? netStep : null} onSeeKnown={() => setView("known")} onNext={() => t.setRecordType("companies")} />}
                </>
              ) : <CardList type="people" rows={shown.filter((r) => !r.own)} me={me} onOpen={(r) => openWho(r, document.activeElement as HTMLElement | null)} />}
              {shown.some((r) => r.own) && (
                <ul className="ppl-cards" aria-label="People you know">
                  {shown
                    .filter((r) => r.own)
                    .map((r) => (
                      <li key={r.key} className="ppl-card">
                        <button type="button" className="ppl-name" onClick={(e) => openWho(r, e.currentTarget)}>
                          <span className="ppl-name-t">{nameOf(r)}</span>
                          <span className="ppl-name-s">
                            {titleOf(r) ?? ""}
                            <span className="ppl-yours">Yours</span>
                          </span>
                        </button>
                        {coName(r)}
                        {knowCell(r)}
                      </li>
                    ))}
                </ul>
              )}
            </>
          )}
          {listed.length > limit && (
            <button type="button" className="btn wb-more" onClick={() => setLimit((x) => x + PAGE)}>
              Show {Math.min(PAGE, listed.length - limit)} more
            </button>
          )}
          {bubble}
          {sheets}
        </div>
      </PageShell>
    );

  return (
    <PageShell template="list" legacy className="wb-host">
      <div className="wb pp">
        <h1 className="lt-title lt-title-own">People<span className="sr-only">: {aside ? "Set aside" : listName}</span></h1>
        {showStrip && (
          <section aria-label="About this page" className={`wb-strip${stage ? " wb-strip-done" : ""}`}>
            {stage === 0 ? (
              <>
                {/* No "What this page is for" banner (owner, Dec 6, 2026): one headline, how it works behind a disclosure. */}
                <span className="wb-strip-t">
                  <strong>See who you know at each company.</strong>
                  <HowThis label="How People works">{peopleStripWords(planKind(me), merlin.length)}</HowThis>
                </span>
                {side !== "step" && (
                  <button type="button" className="btn btn-pine" onClick={() => openStep()}>
                    Connect your network
                  </button>
                )}
              </>
            ) : (
              <>
                <span className="wb-strip-t">
                  <strong>
                    {stepDoneWord(c.start.journey, "network")}
                    {knownN ? `Merlin found ${peopleWords(knownN)}.` : "Your contacts are in."}
                  </strong>{" "}
                  Each one is now a way in.{c.start.journey.next ? ` Next, ${c.start.journey.next.label.replace(/^./, (x) => x.toLowerCase())}.` : ""}
                </span>
                {c.start.journey.next ? (
                  <button type="button" className="btn btn-pine" onClick={() => c.start.runJourney(c.start.journey.next!.key)}>
                    {c.start.journey.next.key === "slack" ? <SlackConnect /> : c.start.journey.next.go}
                  </button>
                ) : null}
                <button type="button" className="tp-flink wb-strip-link" onClick={() => c.openPage("warm")}>
                  See your warm paths
                </button>
              </>
            )}
            <button type="button" className="wb-iconbtn" aria-label="Dismiss" onClick={() => (setStripOff(stage), c.start.dismissStrip(stripKey))}>
              <IconX size={16} />
            </button>
          </section>
        )}

        <div className="ppl-bar">
          <div role="tablist" aria-label="Views" className="ppl-views">
            {PEOPLE_VIEWS.map((v) => {
              const on = view === v.key && !aside;
              return (
                <button
                  key={v.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  className={`ppl-view${on ? " on" : ""}`}
                  onClick={() => {
                    setView(v.key);
                    if (aside) setChips((s) => (s.delete("aside"), new Set(s)));
                  }}
                >
                  {v.label}
                  <Count n={countFor(v.key)} className="ppl-view-n num" />
                  {/* The one known count beside the part listed here: "18 of 38" (lib/countRules.ts knownPartWords says why under the list). */}
                  {v.key === "known" && knownOf !== null && (
                    <span className="ppl-view-n num" data-known-of={knownOf} data-known-listed={counts.known}>
                      of {knownOf.toLocaleString("en-US")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <span className="wb-tb-sp" />
          <button type="button" className="wb-tb m-btn m-btn-secondary m-btn-sm" aria-pressed={!!savedHere?.email || alerted} onClick={() => setSaveOpen(true)}>
            {savedHere?.email || alerted ? "Alert on · new decision makers" : "Save as alert"}
          </button>
          <button type="button" className={`m-btn m-btn-secondary m-btn-sm wb-tb wb-tools-btn${side === "tools" ? " on" : ""}`} aria-pressed={side === "tools"} onClick={() => (setSide(side === "tools" ? "none" : "tools"), setRun(null))}>
            Tools
          </button>
        </div>

        <div className="ppl-bar ppl-bar2">
          <button type="button" className="wb-tb m-btn m-btn-secondary m-btn-sm" aria-pressed={slim} onClick={() => setSlim(!slim)}>
            {cols.length} of {order.length} columns · {slim ? "show more" : "show fewer"}
          </button>
          <button type="button" className={`m-btn m-btn-secondary m-btn-sm wb-tb${chips.size ? " on" : ""}`} aria-expanded={fOpen} onClick={() => setFOpen(!fOpen)}>
            Filter{chips.size ? ` · ${chips.size}` : ""}
          </button>
          <button type="button" className="wb-tb m-btn m-btn-secondary m-btn-sm" onClick={() => (colSort.key ? colSort.clear() : setSort((x) => (x + 1) % 3))}>
            <span>
              Sort<span className="wb-tb-sub">: {colSort.words ?? PEOPLE_SORTS[sort]}</span>
            </span>
          </button>
          <CreditButton earn={1} aria-label="Add a person, plus 1 credit" onClick={() => c.openAdd({ mode: "person" })}>
            Add a person
          </CreditButton>
          <span className="ppl-rows num" role="status">
            {aside ? `${n(listed.length)} set aside` : examples ? "4 example rows" : listLoading ? "Loading people" : `${n(shown.length)} of ${n(listed.length)} people`}
          </span>
          {/* What the count is of, beside it: the view, the list in use and every filter on (trust audit, 2026-12-04). */}
          {!examples && !aside && (
            <span className="ppl-scope" data-scope>
              {scopeWords({ view: PEOPLE_VIEWS.find((v) => v.key === view)!.label, scope, filters: filterNames })}
              {filterNames.length > 0 && (
                <button type="button" className="tp-flink" onClick={() => (setChips(new Set()), setQ(""))}>
                  Clear filters
                </button>
              )}
            </span>
          )}
          {scope === "ideal" && hasIcp && (
            <span className="ppl-ideal">
              <span>{first ? `Already filtered to your ideal client, ${icpSourceWords(me)}.` : "People at your ideal client."}</span>
              <button type="button" className="tp-flink" onClick={c.openProfile}>
                Change your ideal client
              </button>
            </span>
          )}
          {fOpen && (
            <span role="group" aria-label="Filters" className="ppl-chips">
              {CHIPS.map((x) => {
                const on = chips.has(x.key);
                return (
                  <button
                    key={x.key}
                    type="button"
                    aria-pressed={on}
                    className={`ppl-chip${on ? " on" : ""}`}
                    onClick={() =>
                      setChips((s) => {
                        const next = new Set(s);
                        if (on) next.delete(x.key);
                        else next.add(x.key);
                        return next;
                      })
                    }
                  >
                    {x.label}
                  </button>
                );
              })}
              <button type="button" className="tp-flink" onClick={() => (setChips(new Set()), setQ(""))}>
                Clear
              </button>
            </span>
          )}
        </div>

        <div className="ppl-ask">
          <label className="ppl-search">
            <IconSearch size={16} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people by name, company or title" placeholder="Search a name, company or title" />
          </label>
          {/* How you know them leads (trust audit, 2026-12-04): relationship discovery first, where Merlin has evidence. */}
          {hasSources ? (
            <button type="button" className="wb-askchip ppl-lead" onClick={() => (setView("known"), setChips(new Set()), setMsg("The view is People I know: how you know each one, and when you last spoke."))}>
              How you know them · <Count n={knownLoading || tableLoading ? null : counts.known} />
            </button>
          ) : (
            <button type="button" className="wb-askchip ppl-lead" onClick={() => openStep()}>
              How you know them: connect your network
            </button>
          )}
          <button
            type="button"
            className="wb-askchip"
            onClick={() => {
              if (!hasSources) {
                openStep();
                return say("Merlin needs who you know to answer that. Connect your network is open beside the table.");
              }
              setView("dm");
              setChips(new Set(["warm"]));
              setFOpen(true);
              setMsg("The view is Decision makers, with 1 filter: strong or good. Change either above the table.");
            }}
          >
            Decision makers I already know
          </button>
          <button type="button" className="wb-askchip" onClick={() => (setSide("tools"), setRun("name"))}>
            Find the decision maker
          </button>
          {/* An email on file is one Merlin already holds (CONTACT_PRICE to open). It never promises a find: the count is real. */}
          <button
            type="button"
            className="wb-askchip"
            onClick={() => {
              if (listLoading) return;
              if (emails.open > 0) return void (setSide("tools"), setRun("email"));
              if (listed.some((r) => emailOnFile(r))) return void say("Every email in this view already shows. Nothing here costs a credit.");
              say("Merlin has no email on file for anyone in this view, so nothing here costs a credit. On a person, Find email looks for one: it is free, only you see it, and it may come back empty.");
            }}
          >
            {listLoading ? <>Emails on file · <Count n={null} /></> : emails.words}
          </button>
        </div>

        {pickedRows.length > 0 && (
          <SelectionBar type="people" rows={pickedRows} onClear={() => setSelected(new Set())} onPipeline={() => void toPipeline(pickedRows)} onNotes={() => draft(pickedRows)} onPass={() => pass(pickedRows)} />
        )}

        {lockedNote}

        <div className="wb-body">
          <section aria-label="People" className="wb-main">
            {examples ? (
              <div className="ppl-first">
                {side !== "step" && <ConnectPanel variant="inline" start={src} step={first ? netStep : null} onSeeKnown={() => setView("known")} onNext={() => t.setRecordType("companies")} />}
                <div className="ppl-ex-head">
                  <span>
                    <strong>These 4 rows are examples.</strong> This view fills with your own people once you bring in who you know: how you know them, when you last spoke and which of them decide. Only you see it.
                  </span>
                  {side !== "step" ? null : (
                    <span className="ppl-muted">Connect your network is open beside the table.</span>
                  )}
                </div>
                <ExampleTable />
              </div>
            ) : listLoading && tableFailed ? (
              <ListFailed what="People" retry={tableFailed} />
            ) : listLoading ? (
              <ListLoading line={tableLoading ? "Loading people" : "Loading who you know"} />
            ) : listed.length ? (
              <Workbench
                type="people"
                rows={shown}
                cols={cols}
                mine={me.function}
                selected={selected}
                onPick={(key, on) =>
                  setSelected((s) => {
                    const next = new Set(s);
                    if (on) next.add(key);
                    else next.delete(key);
                    return next;
                  })
                }
                onPickAll={(on) => setSelected(on ? new Set(shown.map((r) => r.key)) : new Set())}
                onOpen={(r) => openWho(r)}
                sort="title"
                sorter={colSort}
                onAddColumn={() => (setSide("tools"), setRun(null), setToolsTab("enrich"))}
                cell={cell}
                rowClass={(r) => ((r as PeopleRow).own ? "ppl-own-row" : "")}
              />
            ) : (
              emptyList
            )}
            {!examples && listed.length > limit && (
              <button type="button" className="btn wb-more" onClick={() => setLimit((x) => x + PAGE)}>
                Show {Math.min(PAGE, listed.length - limit)} more
              </button>
            )}
          </section>
          {side === "tools" && (
            <ToolsPanel
              type="people"
              ctx={{ me: live, network: c.network, close: live.plan?.canClose ?? true, sources: { google: !!sources?.google, googleOn: !!paths?.googleOn, linkedin: sources?.linkedin ?? null, csv: sources?.csv ?? null }, icp: hasIcp }}
              tab={toolsTab}
              onTab={setToolsTab}
              run={run}
              onRun={setRun}
              rows={shown.filter((r) => !r.own)}
              picked={pickedRows.filter((r) => !r.own)}
              onDo={onDo}
              onRunDone={runDone}
              onClose={() => setSide("none")}
            />
          )}
          {side === "step" && (
            <SidePanel className="wb-tools ppl-side" label="Connect your network" onClose={() => setSide("none")} take={sideAsked.current}>
              <ConnectPanel
                key={src}
                start={src}
                step={netStep ? { ...netStep, onClose: () => setSide("none") } : null}
                onSeeKnown={() => (setView("known"), setChips(new Set()))}
                onNext={() => t.setRecordType("companies")}
              />
            </SidePanel>
          )}
        </div>

        <div className="wb-bottom">
          <div role="tablist" aria-label="Lists" className="wb-bottom-tabs">
            {(
              [
                // The list's own name, no count: the count is the view's, beside the rows (scopeWords).
                ["all", SCOPE_WORDS.all],
                ...(hasIcp ? [["ideal", SCOPE_WORDS.ideal] as [Scope, string]] : []),
                ["pipe", SCOPE_WORDS.pipe],
              ] as [Scope, string][]
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={scope === k} className={`wb-btab${scope === k ? " on" : ""}`} onClick={() => setScope(k)}>
                {label}
              </button>
            ))}
          </div>
          {/* Not a tab: a tablist holds only its tabs (axe aria-required-children). */}
          <button type="button" className="wb-btab wb-btab-add" onClick={() => (setScope("all"), setChips(new Set()), t.clearFilters())}>
            + New list
          </button>
          {status ? (
            <span className="wb-status" aria-live="polite">
              {status}
            </span>
          ) : (
            <StatusLine me={live} run={lastRun} />
          )}
        </div>

        {bubble}
        {sheets}
      </div>
    </PageShell>
  );
}

/** The four example rows of a first visit: labelled, outside every count, with nothing to press. */
function ExampleTable() {
  return (
    <div className="wb-scroll">
      <table className="wb-table ppl-ex" aria-label="Example rows">
        <thead>
          <tr className="wb-head">
            <th scope="col" className="wb-th">Name and title</th>
            <th scope="col" className="wb-th">Company</th>
            <th scope="col" className="wb-th">How you know them</th>
            <th scope="col" className="wb-th">Last touch</th>
            <th scope="col" className="wb-th">Relationship</th>
          </tr>
        </thead>
        <tbody>
          {EXAMPLE_PEOPLE.map((x) => (
            <tr key={x.value.name} className="ppl-ex-row">
              <td className="wb-td">
                <span className="tp-stack">
                  <span>
                    {x.value.name} <span className="ppl-ex-tag">{x.label}</span>
                  </span>
                  <span className="tp-stack-sub">{x.value.title}</span>
                </span>
              </td>
              <td className="wb-td">
                <span className="tp-stack">
                  <span>A company on Merlin</span>
                  <span className="tp-stack-sub">{x.value.seat}</span>
                </span>
              </td>
              <td className="wb-td">
                <span className="tp-stack">
                  <span className={`ppl-warm ppl-warm-${x.value.warm === "In your contacts" ? "cold" : x.value.warm.toLowerCase()}`}>{x.value.warm}</span>
                  <span className="tp-stack-sub">{x.value.why}</span>
                </span>
              </td>
              <td className="wb-td">
                <span className="tp-stack">
                  <span>{x.value.last}</span>
                  {x.value.lastKind && <span className="tp-stack-sub">{x.value.lastKind}</span>}
                </span>
              </td>
              <td className="wb-td">{x.value.rel ? <span className="ppl-rel">{x.value.rel}</span> : <span className="ppl-muted">Not on file</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
