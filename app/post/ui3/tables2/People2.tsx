"use client";

/**
 * People as a table or cards (RN_TABLES2): the owner's drawings of Dec 31, 2026, in the look of the Companies page. The rows,
 * their locks and every rule are the People page's own (people/peopleModel.ts); this file is how they show. One row a person:
 * how the member knows them, how to reach them and the one next step that works today.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMore, usePlace, usePlaceSet } from "../../../ui/place";
import { useToast } from "../../../ui/shared";
import { knownPartWords } from "@/lib/countRules";
import { buyerNoteMove, moveSent } from "@/lib/moves";
import { lockedKnowWords } from "@/lib/paths/types";
import { STAGE_WORDS } from "@/lib/pipeline";
import { openPlans } from "../../Billing";
import { firstOf, ownOf } from "../../firstVisit";
import { SaveViewSheet } from "../../Hunt";
import { stepOf } from "../../journey";
import { ListFailed } from "../../loadState";
import { NoteSheet } from "../../MoveNote";
import { EMPTY_FILTERS, absolutePlace, activeCount, applyFilters, criteriaOf, icpEmpty, rowsFor, withIcpSpelled, type CoInfo, type Filters, type Row } from "../../model";
import { ConnectPanel, warmWord, type SourceKey } from "../../network/ConnectPanel";
import { useKnown, usePaths } from "../../network/usePaths";
import { openWay } from "../../network/useWays";
import { PassSheet } from "../../PeerSheets";
import { dayWords, shownPerson, srcLine, useKnownByRecord } from "../../PersonBubble";
import { asAsk, markAsSent, pipelineAct, usePipeline } from "../../pipelineStore";
import { factPlace, hayOf, inView, knows, nameOf, ownRows, passesChips, sortPeople, titleOf, withKnown, emailOnFile, type Chip, type PeopleRow, type PeopleScope, type PeopleView } from "../../people/peopleModel";
import { peopleStart, peopleStarted } from "../../people/start";
import { askGo, useApp } from "../../shell/pages";
import { NameAndTitle, RowFact } from "../../Tables";
import { useUi } from "../../ui";
import { SelectionBar } from "../../workbench/SelectionBar";
import { ToolsPanel } from "../../workbench/ToolsPanel";
import type { ToolDo, ToolTab } from "../../workbench/tools";
import { useWorkbenchSort, type ExtraSorts } from "../../workbench/useWorkbenchSort";
import { useAddThem } from "../AddConfirm";
import { Many, One } from "../companies/pops";
import { dealOf, pastTarget, stageLabel } from "../dealState";
import { PageShell } from "../frames";
import { useUi3Head } from "../head";
import { coTitle } from "../model";
import { Av, Wait } from "../parts";
import { PersonCard } from "../PersonCard";
import { useRecords } from "../recordStore";
import { SourceLogo } from "../SourceLogo";
import { Contact, PersonNext, canAdd, viaOf, type PersonActs } from "./PersonBits";
import { AddBtn, Card, Co, Columns, Dash, Find, Lock, Mu, PickBar, SaveView, Sigs, Table, Tag, ToolsMenu, Top, Two, Win, useCols, useFace, usePicked, type ToolLine } from "./parts";
import { StepSheet, WriteTo, companiesOf, refTo } from "./shared";
import { C, PEOPLE_HEADS, PEOPLE_ORDER, PEOPLE_SIGS, PEOPLE_TABS, SCOPES, SIZES, T, firstName, plain, type PeopleSig } from "./words";
import "../companies/companies.css";
import "../../workbench/workbench.css";
import "./tables2.css";

const PAGE = 50;
const LEAD = { k: "name", l: "Person", d: "on" } as const;
const relOf = (r: PeopleRow) => (r.p?.cells.relationship?.s === "value" ? r.p.cells.relationship.v : null);
/** Their part in it, as the drawing says it: the member reads who decides first, then what they did. */
const partOf = (r: PeopleRow): { a: string; b?: string } | null => {
  const rel = relOf(r);
  if (!rel) return null;
  if (rel === "Hiring for the seat") return { a: "Decision maker", b: "Hired a fractional" };
  if (rel === "Reported to") return { a: "Decision maker", b: "Managed a fractional" };
  const fn = r.e?.cells.function?.s === "value" ? r.e.cells.function.v : null;
  return rel === "Decision maker" ? { a: rel, b: fn ?? undefined } : { a: rel };
};

export function People2() {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  useUi3Head([], "People");
  const t = c.table;
  const me = c.me;
  const live = ui.me;
  const hasIcp = !icpEmpty(me.icp);
  const known = useKnown();
  const { view: paths } = usePaths();
  const pipe = usePipeline().view;
  const byRecord = useKnownByRecord();
  const addThem = useAddThem();
  const netStep = stepOf(c.start.journey, "network");
  const startAt = useRef(peopleStart());
  useEffect(peopleStarted, []);
  const [first] = useState(() => firstOf("people", ownOf("people", me)).first);

  /* ----- what is on screen, kept with the page ----- */
  const [view, setView] = usePlace<PeopleView>("ppl.view", startAt.current?.view ?? "dm", { home: "dm" });
  const [scope, setScope] = usePlace<PeopleScope>("ppl.scope", first && hasIcp ? "ideal" : "all");
  const [chips, setChips] = usePlaceSet<Chip>("ppl.chips");
  const [sig, setSig] = usePlace<PeopleSig | "">("ppl.sig", "", { home: "" });
  const [q, setQ] = usePlace<string>("ppl.q", "");
  const [order, setOrder] = usePlace<number>("ppl.sort", 0);
  const [face, setFace] = useFace("pp", me.id);
  const [cols, setCols] = useCols("pp", me.id, PEOPLE_HEADS);
  const aside = chips.has("aside");
  const words = q.trim().toLowerCase();

  const sources = known.known?.sources ?? null;
  const hasSources = !!me.started?.network || !!(sources && (sources.google || sources.linkedin !== null || sources.csv !== null));
  const had = useRef(hasSources);
  useEffect(() => {
    if (hasSources && !had.current) void c.refresh();
    had.current = hasSources;
  }, [hasSources, c]);

  /* ----- the rows ----- */
  const { merlin, own } = useMemo(() => {
    const base = rowsFor("people", c.infos);
    return { merlin: withKnown(base, byRecord), own: ownRows(known.known?.people ?? [], new Map(c.infos.map((i) => [i.c.id, i])), new Set(base.map((r) => r.p!.id))) };
  }, [c.infos, known.known?.people, byRecord]);
  const tableLoading = c.waiting;
  const knownLoading = !known.known && !known.off && !known.failed;
  const loading = tableLoading || (knownLoading && (view === "all" || view === "known"));
  const pipeIds = useMemo(() => new Set((pipe?.entries ?? []).filter((e) => e.stage !== "lost" && e.stage !== "notnow").map((e) => e.company)), [pipe]);
  const stageOf = useMemo(() => new Map((pipe?.entries ?? []).map((e) => [e.company, STAGE_WORDS[e.stage]])), [pipe]);
  const ways = (id: string) => paths?.counts?.[id]?.n ?? 0;
  const eff: Filters = useMemo(() => ({ ...(t.filters ?? EMPTY_FILTERS), icp: scope === "ideal" && hasIcp }), [t.filters, scope, hasIcp]);
  const scoped = useMemo(() => {
    const keep = new Set(applyFilters(merlin, eff, t.tab, "", me).rows.map((r) => r.key));
    const m = merlin.filter((r) => keep.has(r.key) && (scope !== "pipe" || pipeIds.has(r.i.c.id)));
    const cos = new Set(m.map((r) => r.i.c.id));
    // The member's own people go where their company is in this list.
    const o = own.filter((r) => (scope === "all" ? true : scope === "pipe" ? pipeIds.has(r.i.c.id) : cos.has(r.i.c.id) || applyFilters(rowsFor("companies", [r.i]), eff, "all", "", me).rows.length > 0));
    return [...m, ...o];
  }, [merlin, own, eff, t.tab, me, scope, pipeIds]);
  const counts = useMemo(() => {
    const out = { dm: 0, hired: 0, known: 0, all: 0 } as Record<PeopleView, number>;
    for (const r of scoped) for (const v of PEOPLE_TABS) if (inView(r, v.k, false)) out[v.k]++;
    return out;
  }, [scoped]);
  const countFor = (v: PeopleView): number | null => (v === "all" || tableLoading || (knownLoading && v === "known") ? null : counts[v]);
  /** This view with its filters, before a color chip. */
  const base = useMemo(() => scoped.filter((r) => inView(r, view, aside) && passesChips(r, chips, { pipe: pipeIds }) && (!words || hayOf(r).includes(words))), [scoped, view, aside, chips, pipeIds, words]);
  const passes = (r: PeopleRow, k: PeopleSig | ""): boolean => (k === "known" ? knows(r) : k === "step" ? !knows(r) && !r.k?.away && ways(r.i.c.id) > 0 : k === "email" ? emailOnFile(r) : k === "nopipe" ? !pipeIds.has(r.i.c.id) : true);
  const sigN = useMemo(() => {
    const out = { known: 0, step: 0, email: 0, nopipe: 0 } as Record<PeopleSig, number>;
    for (const r of base) for (const s of PEOPLE_SIGS) if (passes(r, s.k)) out[s.k]++;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, paths, pipeIds]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const listed = useMemo(() => sortPeople(sig ? base.filter((r) => passes(r, sig)) : base, order, ways), [base, sig, order, paths, pipeIds]);

  const sorts: ExtraSorts = useMemo(
    () => ({
      name: { get: (r) => nameOf(r as PeopleRow) },
      know: { kind: "number", get: (r) => (knows(r as PeopleRow) ? 1000 : paths?.counts?.[r.i.c.id]?.n ?? null), says: { desc: "who you know first", asc: "who you know last" } },
      contact: { kind: "number", get: (r) => factPlace(r as PeopleRow, "email") * 10 + factPlace(r as PeopleRow, "phone"), says: { desc: "on file first", asc: "missing first" } },
      last: { kind: "date", get: (r) => (knows(r as PeopleRow) ? (r as PeopleRow).k!.last ?? null : null) },
      pipe: { get: (r) => stageOf.get(r.i.c.id) ?? null },
      linkedin: { kind: "number", get: (r) => factPlace(r as PeopleRow, "linkedin"), says: { desc: "on file first", asc: "missing first" } },
      relationship: { get: (r) => ((x) => (x ? `${x.a} ${x.b ?? ""}` : null))(partOf(r as PeopleRow)) },
    }),
    [paths, stageOf],
  );
  const heads = PEOPLE_HEADS.filter((h) => cols.includes(h.k));
  const sorter = useWorkbenchSort(listed, useMemo(() => [{ id: "name", label: "Person" }, ...PEOPLE_HEADS.map((h) => ({ id: h.k, label: h.l }))], []), `people2.${view}`, sorts);
  const listKey = `${view}|${scope}|${[...chips].join()}|${sig}|${words}|${order}|${JSON.stringify(t.filters)}`;
  const [limit, setLimit] = useMore("ppl.rows", listKey, PAGE);
  const rows = (face === "table" ? sorter.rows : listed).slice(0, limit);
  const pk = usePicked(listKey);
  const picked = rows.filter((r) => pk.picked.has(r.key));
  // Who can introduce the member there: read for the companies on screen, never for every one.
  const recs = useRecords(useMemo(() => [...new Set(rows.filter((r) => !r.i.c.hidden && !knows(r) && ways(r.i.c.id) > 0).map((r) => r.i.c.id))], [rows.map((r) => r.key).join(), paths])); // eslint-disable-line react-hooks/exhaustive-deps

  /* ----- what a tap does ----- */
  const [card, setCard] = useState<{ r: PeopleRow; el: HTMLElement } | null>(null);
  const [write, setWrite] = useState<PeopleRow | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [notes, setNotes] = useState<PeopleRow[]>([]);
  const [refer, setRefer] = useState<CoInfo[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [connect, setConnect] = useState<SourceKey | null>(startAt.current?.step ? "google" : null);
  const [tools, setTools] = useState<{ tab: ToolTab; run: string | null } | null>(null);
  const [more, setMore] = useState(false);
  const acts: PersonActs = { write: setWrite, ask: (r) => setStep(r.i.c.id), open: (r, el) => setCard({ r, el }) };
  const toPipeline = async (xs: readonly PeopleRow[]) => {
    const cos = companiesOf(xs);
    const open = cos.filter((i) => !i.c.hidden && !pipeIds.has(i.c.id));
    if (!open.length) return toast(cos.some((i) => i.c.hidden) ? "Unlock the company first. Then you can add it to your pipeline." : "Those companies are already in your pipeline.");
    const r = await pipelineAct({ type: "pipeline.add", companyIds: open.map((i) => i.c.id) });
    toast(r.message || `${plain(open.length, "company", "companies")} added to your pipeline.`, !r.ok);
  };
  const draft = (xs: readonly PeopleRow[]) => {
    const named = xs.filter((r) => !r.own && r.p && shownPerson(r.p) && !r.i.c.hidden);
    if (!named.length) return toast("Merlin writes notes only to people whose names you can see.", true);
    if (named.length < xs.length) toast(`${plain(xs.length - named.length, "person", "people")} left out: their name is hidden, or they are only in your contacts.`);
    setNotes(named);
  };
  const onDo = (d: ToolDo) => {
    if (d.kind === "run") return setTools((x) => ({ tab: x?.tab ?? "enrich", run: d.col }));
    setTools(null);
    if (d.kind === "connect") return setConnect(d.source);
    if (d.kind === "scope") return setScope(d.scope);
    if (d.kind === "agent") return c.openPage("agent");
    if (d.kind === "type") return t.setRecordType(d.type);
    if (d.kind === "alert") return d.trigger === "leader" && live.plan?.tier === "free" ? openPlans("billing") : askSave();
    if (d.kind !== "action") return;
    if (!picked.length) return toast("Tick the people first.");
    if (d.action === "pipeline") return void toPipeline(picked);
    if (d.action === "notes") return draft(picked);
    if (d.action === "pass") return setRefer(companiesOf(picked));
  };

  /* ----- a view of this page, kept by name ----- */
  const here = absolutePlace({ t: "people", v: t.tab, s: null, f: eff, q: "" });
  const saved = me.savedViews ?? [];
  const existing = saved.find((v) => v.place === here) ?? null;
  const mine = saved.filter((v) => v.kind === "people");
  const askSave = () => {
    const cap = me.plan?.limits.savedViews;
    if (!existing && cap != null && me.onboarded && saved.length >= cap) return openPlans("views");
    setSaveOpen(true);
  };
  const save = async (name: string, email: boolean) => {
    const r = await ui.act({ type: "savedView", op: "save", name, email, place: here, criteria: criteriaOf(withIcpSpelled(eff, me.icp), null), list: { kind: "people", alert: { on: email, email, slack: email } } }, { quiet: true });
    if (r.ok) toast(r.message || "Saved.");
    return r.ok;
  };

  /* ----- the cells ----- */
  const who = (r: PeopleRow, s = 32, sub = true): ReactNode => {
    const nm = nameOf(r);
    if (nm)
      return (
        <button type="button" className="t2-who" aria-haspopup="dialog" onClick={(e) => (e.stopPropagation(), acts.open(r, e.currentTarget))}>
          <Av name={nm} s={s} />
          {sub ? <Two a={nm} b={titleOf(r)} /> : <b>{nm}</b>}
        </button>
      );
    if (r.i.c.hidden || !r.p)
      return (
        <span className="t2-who">
          <Lock s={s} />
          {sub ? <Two a={T.hiddenName} b={T.hiddenSub} /> : <b>{T.hiddenName}</b>}
        </span>
      );
    return <NameAndTitle i={r.i} e={r.e} p={r.p} />;
  };
  const know = (r: PeopleRow): ReactNode => {
    if (r.k?.away) return <Mu title="You said this person is not a contact.">{T.setAside}</Mu>;
    if (knows(r))
      return (
        <span className="t2-know" title={[warmWord(r.k!.warmth), r.k!.why, srcLine(r.k!.src)].filter((x, i, a) => x && a.indexOf(x) === i).join(". ")}>
          <Tag c={C.mint}>{T.contacts}</Tag>
          <SourceLogo marks={r.k!.marks ?? []} />
        </span>
      );
    const n = ways(r.i.c.id);
    if (!n) return hasSources || !first ? <Mu>{T.noOne}</Mu> : <button type="button" className="t2-ad" onClick={(e) => (e.stopPropagation(), setConnect("google"))}>+ Your contacts</button>;
    const via = viaOf(r, recs.get(r.i.c.id));
    if (via)
      return (
        <span className="t2-know" title={`${via} can introduce you`}>
          <Av name={via} s={28} />
          {via}
        </span>
      );
    if (r.i.c.hidden)
      return (
        <span className="t2-know">
          <Lock s={26} />
          <span className="t2-wr">{T.oneStep(n)}</span>
        </span>
      );
    return (
      <button type="button" className="t2-link" onClick={(e) => (e.stopPropagation(), openWay(r.i.c.id))}>
        {T.waysIn(n)}
      </button>
    );
  };
  const cell = (k: string, r: PeopleRow): ReactNode => {
    if (k === "name") return who(r);
    if (k === "company") return <span className="cg3-cell"><Co i={r.i} sub={face === "table" && stageOf.has(r.i.c.id) ? stageLabel(dealOf(pipe?.entries, r.i.c.id)?.stage) : null} /></span>;
    if (k === "relationship") {
      const x = partOf(r);
      return x ? <Two a={x.a} b={x.b} /> : r.p && !r.own ? <RowFact t={{ entity: "contact", id: r.p.id, field: "relationship" }} cell={r.p.cells.relationship} /> : <Dash />;
    }
    if (k === "know") return know(r);
    if (k === "contact") return <Contact r={r} />;
    if (k === "last") return knows(r) && r.k!.last ? <span title={r.k!.lastKind ?? undefined}>{dayWords(r.k!.last)}</span> : <Dash />;
    if (k === "pipe") {
      const st = stageOf.get(r.i.c.id);
      if (st)
        return (
          <button type="button" className="t2-tag" onClick={(e) => (e.stopPropagation(), c.openPage("pipeline"))}>
            <Tag c={C.blue}>{st}</Tag>
          </button>
        );
      if (r.i.c.hidden) return <Mu>{T.after}</Mu>;
      return (
        <button type="button" className="t2-ad" aria-label={`Add ${r.i.c.name} to your pipeline`} onClick={(e) => (e.stopPropagation(), void toPipeline([r]))}>
          + Add
        </button>
      );
    }
    if (k === "linkedin") {
      const v = r.p?.cells.linkedin?.s === "value" ? r.p.cells.linkedin.v : r.k?.profile ?? null;
      if (v && /^https?:\/\//i.test(v))
        return (
          <a className="t2-link" href={v} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            Open profile
          </a>
        );
      if (r.i.c.hidden) return <Mu>{T.after}</Mu>;
      return r.p && !r.own && nameOf(r) ? <RowFact t={{ entity: "contact", id: r.p.id, field: "linkedin" }} cell={r.p.cells.linkedin} addLabel="LinkedIn" /> : <Dash />;
    }
    return null;
  };
  const cardOf = (r: PeopleRow) => {
    const nm = nameOf(r);
    const f = nm ? firstName(nm) : null;
    const co = coTitle(r.i);
    const n = ways(r.i.c.id);
    const via = viaOf(r, recs.get(r.i.c.id));
    const p = partOf(r);
    const fn = r.e?.cells.function?.s === "value" ? r.e.cells.function.v.toLowerCase() : null;
    const person = f ?? "This person";
    const [col, h]: [string, ReactNode] = r.k?.away
      ? [C.sand, `You set ${person} aside`]
      : knows(r)
        ? [C.mint, <>{person} is in your contacts <SourceLogo marks={r.k!.marks ?? []} size={18} /></>]
        : via
          ? [C.lime, `${via} can introduce you`]
          : n && r.i.c.hidden
            ? [C.lime, T.oneStep(n)]
            : p?.b === "Hired a fractional" || p?.b === "Managed a fractional"
              ? [C.peach, `${person} ${p.b.toLowerCase()}`]
              : p?.a === "Decision maker"
                ? [canAdd(r, "email") ? C.blue : C.gold, `${person} decides on ${fn ? `${fn === "revops" ? "RevOps" : fn} hires` : "hires"}`]
                : [C.sand, `${person} works at ${co}`];
    return (
      <Card key={r.key} k={r.key} c={col} head={who(r, 34, false)} h={h} p={<><span>{titleOf(r) ? `${titleOf(r)}, ` : ""}</span><Plain i={r.i} /></>} open={(el) => acts.open(r, el)}>
        <PersonNext r={r} via={via} acts={acts} long />
      </Card>
    );
  };

  /* ----- the page ----- */
  const filtered = !!sig || !!words || chips.size > 0 || scope !== "all" || activeCount(t.filters) > 0;
  /** Your ideal client alone is said on its own button, which also takes it off. */
  const clearable = !!sig || !!words || chips.size > 0 || scope === "pipe" || activeCount(t.filters) > 0;
  const clear = () => (setSig(""), setQ(""), setChips(new Set()), setScope("all"), activeCount(t.filters) > 0 && t.clearFilters());
  const noNetwork = view === "known" && !aside && !hasSources;
  const asideN = useMemo(() => scoped.filter((r) => r.k?.away).length, [scoped]);
  const lines: ToolLine[] = [
    { l: "Find work emails", go: () => setTools({ tab: "enrich", run: "email" }) },
    { l: "Find the decision maker", go: () => setTools({ tab: "enrich", run: "name" }) },
    { l: "Bring in your contacts", go: () => setConnect("google") },
    { l: "Get alerts on this list", go: askSave },
    { l: hasIcp ? "Change your ideal client" : "Set your ideal client", go: c.openProfile },
    ...(asideN || aside ? [{ l: aside ? "Show everyone again" : "People you set aside", n: aside ? null : asideN, go: () => (setView("all"), setChips(aside ? new Set() : new Set<Chip>(["aside"]))) }] : []),
    { l: "See all tools", go: () => setTools({ tab: "enrich", run: null }) },
  ];
  const all = known.known?.count ?? null;
  const part = view === "known" && !aside && all && !loading && counts.known < all.known ? knownPartWords(counts.known, all) : null;
  const locked = view === "known" && !aside ? lockedKnowWords(known.known?.locked ?? 0) : null;
  const connectBox = (inline?: boolean) => <ConnectPanel variant={inline ? "inline" : undefined} start={connect ?? "google"} step={first ? netStep : null} onSeeKnown={() => (setConnect(null), setView("known"), setChips(new Set()))} onNext={() => (setConnect(null), t.setRecordType("companies"))} />;
  return (
    <PageShell template="list" className="cg3 t2">
      <h1 className="sr-only">People</h1>
      <Top name="People" on={view} set={(k) => (setView(k), setSig(""), aside && setChips(new Set()))} face={face} setFace={setFace} tabs={PEOPLE_TABS.map((x) => ({ ...x, n: countFor(x.k) }))} />
      {!noNetwork && (
        <Sigs list={PEOPLE_SIGS.map((x) => ({ ...x, n: loading ? null : sigN[x.k] })).filter((x) => x.n !== 0 || sig === x.k)} on={sig || null} set={(k) => setSig(k ?? "")} total={loading || (view === "all" && !filtered) ? null : base.length} />
      )}
      <div className="cg3-filters">
        <Find q={q} set={setQ} label="Search people" />
        <Many label={T.size} of={SIZES.map((x) => x.k)} say={(k) => SIZES.find((x) => x.k === k)!.l} on={[...chips].filter((x) => /^s\d$/.test(x))} set={(xs) => setChips(new Set([...[...chips].filter((x) => !/^s\d$/.test(x)), ...(xs as Chip[])]))} />
        <One label={T.lists} of={SCOPES.filter((x) => x.k !== "ideal" || hasIcp)} on={scope === "all" ? null : scope} set={(x) => setScope(x ?? "all")} />
        {view === "known" && (
          <button type="button" className={`cg3-f${chips.has("warm") ? " on" : ""}`} aria-pressed={chips.has("warm")} onClick={() => setChips((s) => ((n) => (n.has("warm") ? n.delete("warm") : n.add("warm"), n))(new Set(s)))}>
            Strong or good
          </button>
        )}
        {clearable && (
          <button type="button" className="cg3-ln" onClick={clear}>
            {T.clear}
          </button>
        )}
        <span className="cg3-rt">
          <AddBtn l="Add a person" go={() => c.openAdd({ mode: "person" })} />
          <ToolsMenu ask="Ask Merlin about these people" vocab={{ myFn: me.function ?? null, hasIcp }} onAsk={(plan, text) => askGo(c, plan, text)} lines={lines} />
          {face === "cards" ? <One always end label={T.sort} of={PEOPLE_ORDER} on={order} set={(x) => setOrder(x ?? 0)} /> : <Columns heads={PEOPLE_HEADS} on={cols} set={setCols} />}
          {face === "table" && <SaveView mine={mine} open={(v) => t.openView(v)} save={askSave} />}
        </span>
      </div>
      {(part || locked) && (
        <p className="t2-note" role="note" data-known-part={part ? "1" : undefined}>
          {part ?? locked}{" "}
          <button type="button" className="cg3-ln" onClick={() => c.openPage("find")}>
            Find a company by its name
          </button>
        </p>
      )}
      <div id="tp-results" tabIndex={-1} className="cg3-body">
        {loading && c.fullFailed ? (
          <ListFailed what="People" retry={c.fullFailed} />
        ) : loading ? (
          <Wait line="Loading people" shape={face === "table" ? "table" : "cards"} />
        ) : noNetwork ? (
          <div className="t2-connect">{connectBox(true)}</div>
        ) : !rows.length ? (
          <div className="cg3-empty" data-empty>
            <h2>{aside ? "You have set no one aside." : view === "known" && !filtered ? "Nobody you know is at a company on Merlin yet." : "No one matches these filters."}</h2>
            <button type="button" className="cg3-go" onClick={() => (aside || filtered ? (clear(), aside && setView("all")) : setView("all"))}>
              {filtered && !aside ? T.clear : "See everyone"}
            </button>
          </div>
        ) : face === "table" ? (
          <Table
            cls="t2-ppl"
            name={PEOPLE_TABS.find((x) => x.k === view)!.l}
            lead={LEAD}
            heads={heads}
            rows={rows}
            cell={cell}
            next={(r) => <PersonNext r={r} via={viaOf(r, recs.get(r.i.c.id))} acts={acts} />}
            sorter={sorter}
            picked={pk.picked}
            pick={pk.pick}
            pickAll={(on) => pk.all(rows.map((r) => r.key), on)}
            open={acts.open}
            say={(r) => nameOf(r) ?? `a person at ${coTitle(r.i)}`}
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
      {!loading && !noNetwork && rows.length > 0 && (
        <div className="cg3-foot">
          <span role="status">{view === "all" && !filtered ? `${plain(rows.length, "person", "people")} on this page` : rows.length < listed.length ? `${rows.length} of ${plain(listed.length, "person", "people")}` : plain(listed.length, "person", "people")}</span>
        </div>
      )}
      {picked.length > 0 && face === "table" && (
        <PickBar n={picked.length} onPipeline={() => void toPipeline(picked)} onNotes={() => draft(picked)} onPass={() => setRefer(companiesOf(picked))} onOpen={picked.some((r) => r.i.c.hidden || r.p?.cells.name?.s === "locked") ? () => setMore(true) : undefined} onClear={pk.clear} />
      )}

      {/* ----- what opens over the page, each in the middle of the screen ----- */}
      {card && <PersonCard at={card.el} r={refTo(card.r.i, card.r.p, card.r.k)} onClose={() => setCard(null)} />}
      {write && <WriteTo r={refTo(write.i, write.p, write.k)} onClose={() => setWrite(null)} onNone={() => (setWrite(null), addThem.open({ companyId: write.i.c.id, company: write.i.c.name, own: !!write.i.c.added, name: nameOf(write), title: titleOf(write), known: write.k, knownKey: write.k?.key ?? null, rec: write.own ? null : (write.p ?? null) }))} />}
      {step && <StepSheet key={step} id={step} onClose={() => setStep(null)} />}
      {saveOpen && <SaveViewSheet defaultName={scope === "ideal" ? "People at your ideal client" : PEOPLE_TABS.find((x) => x.k === view)!.l} emailOn={c.view.email} existing={existing} onSave={save} onClose={() => setSaveOpen(false)} />}
      {connect && !noNetwork && (
        <Win label="Bring in your contacts" onClose={() => setConnect(null)}>
          {connectBox()}
        </Win>
      )}
      {tools && (
        <Win label="Tools" bare onClose={() => setTools(null)}>
          <ToolsPanel
            type="people"
            ctx={{ me: live, network: c.network, close: live.plan?.canClose ?? true, sources: { google: !!sources?.google, googleOn: !!paths?.googleOn, linkedin: sources?.linkedin ?? null, csv: sources?.csv ?? null }, icp: hasIcp }}
            tab={tools.tab}
            onTab={(tab) => setTools({ tab, run: null })}
            run={tools.run}
            onRun={(run) => setTools({ tab: tools.tab, run })}
            rows={rows.filter((r) => !r.own)}
            picked={picked.filter((r) => !r.own)}
            onDo={onDo}
            onRunDone={() => setTools(null)}
            onClose={() => setTools(null)}
          />
        </Win>
      )}
      {more && (
        <Win label="Unlock the rows you picked" onClose={() => setMore(false)}>
          <h2>Unlock the rows you picked</h2>
          <SelectionBar type="people" rows={picked as Row[]} onClear={() => (setMore(false), pk.clear())} onPipeline={() => (setMore(false), void toPipeline(picked))} onNotes={() => (setMore(false), draft(picked))} onPass={() => (setMore(false), setRefer(companiesOf(picked)))} onDone={() => setMore(false)} />
        </Win>
      )}
      {notes[0] &&
        (() => {
          const r = notes[0];
          const next = () => setNotes((x) => x.slice(1));
          if (pastTarget(dealOf(pipe?.entries, r.i.c.id))) return <StepSheet key={r.key} id={r.i.c.id} onClose={next} />;
          const move = buyerNoteMove(r.i.c, { p: r.p!, e: r.e ?? null, rel: relOf(r) }, live);
          return <NoteSheet key={r.key} m={move} row={{ id: r.i.c.id, kinds: [], lines: [] }} me={live} onClose={next} onSent={(_ch, help) => (void markAsSent(toast, { type: "pipeline.sent", companyId: r.i.c.id, from: "record", ...moveSent(move), ...asAsk(help) }), next())} onClaude={next} sentLabel={notes.length > 1 ? `Mark as sent, next of ${notes.length}` : "Mark as sent"} />;
        })()}
      {refer[0] && <PassSheet key={refer[0].c.id} company={refer[0].c.id} from="record" infos={c.infos} onClose={() => setRefer((x) => x.slice(1))} />}
    </PageShell>
  );
}

/** A company in a card's line: its name is a tap to its page there too. */
function Plain({ i }: { i: CoInfo }) {
  const c = useApp();
  return (
    <a className="t2-plain" href={`?c=${encodeURIComponent(i.c.id)}`} onClick={(e) => (e.stopPropagation(), e.metaKey || e.ctrlKey || e.shiftKey || (e.preventDefault(), c.openCompany(i.c.id)))}>
      {coTitle(i)}
    </a>
  );
}
