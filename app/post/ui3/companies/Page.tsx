"use client";

/**
 * Companies (RN_NEED, owner decision Dec 31, 2026): five tabs, the signal chips with one color each, filters and an order the
 * server applies to the whole tab, and the same companies as cards or as a table, 50 at a time. Free is the same page with the
 * names hidden. Every word is in words.ts, the rules in filters.ts and targetsModel.ts. "Full table" is the workbench, for what
 * this table doesn't do yet.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMore, usePlace } from "../../../ui/place";
import { failedBusy } from "../../../ui/netGuard";
import { useToast } from "../../../ui/shared";
import { FUNCTIONS } from "@/lib/tableFields";
import { HIRE_KINDS, fracHires } from "@/lib/fracHires";
import { metOn } from "@/lib/idealClient";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import type { Me } from "@/lib/tableTypes";
import { hireSay } from "@/lib/roleWork";
import { withCommas } from "@/lib/withCommas";
import { ui3Action } from "@/lib/ui3";
import { useApp } from "../../shell/pages";
import { Anchored, useUi } from "../../ui";
import { openPlans } from "../../Billing";
import { SaveViewSheet } from "../../Hunt";
import { store } from "../../hooks";
import { proOpensUsed } from "../../display";
import { markOpened, useFlashRow } from "../../keepOpened";
import { LockedPairCell, lockedPairOn } from "../../LockedPair";
import { EMPTY_FILTERS, absolutePlace, coFitFacts, countryOf, criteriaOf, regionOf, rowsFor, shown, type Filters } from "../../model";
import { loadPaths } from "../../network/usePaths";
import { usePipeline, useTargetIds } from "../../pipelineStore";
import { COMPANY_COLUMNS } from "../../workbench/columns";
import { companyCell } from "../../workbench/cells";
import { PageShell } from "../frames";
import { useUi3Head } from "../head";
import { ListFailed } from "../../loadState";
import { BUSY_WORDS } from "../../states";
import { coTitle, plural } from "../model";
import { NextStepSheet } from "../NextStep";
import { Av, CoLogo, Wait, ownClick } from "../parts";
import { useRecord } from "../recordStore";
import { askedCoView, onTargetsMode, takeCoView } from "../targetsMode";
import { rowDay, targetsAsk, type HiredAsk, type TargetsAsk, type TRow } from "../targetsModel";
import { useTargetsPages } from "../targetsPages";
import { KNOWS, coFilters, narrows, sigOf, SIGS, type CoChoices, type CoFilters, type Order, type Sig } from "./filters";
import { ASK_FRACTIONAL, CO_TABS, HEADS, KNOW_SAY, LAST_SAY, NO_SIG, SIG_SAY, SORT_SAY, W, aAn, emptySay, hiredLine, hiredSay, repeatHead, sigHead, type CoTab } from "./words";
import "./companies.css";

const PAGE = 50;
/** Below this many opportunities the page goes on with Fractional Friendly under them, so a short list never leaves it empty. */
const FEW = 12;
type Face = "cards" | "table";
/** The columns that can be put away or added: the drawn ones, then every other one the full table has. */
const EXTRA = COMPANY_COLUMNS.filter((x) => !["company", "industry", "employees", "hq"].includes(x.id));
const DRAWN = HEADS.filter((h) => h.k !== "company").map((h) => h.k);

/* ---------- what a company's card says ---------- */
interface Says {
  head: string | null;
  sig: Sig | null;
  day: string | null;
  /** The role is a fractional one: the question worth asking has approved words. */
  frac: boolean;
  /** Under Fractional Friendly: the functions and the latest month. */
  line: string | null;
}
const shortDay = (d: string | null): string | null => {
  const ms = Date.parse(`${(d ?? "").slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  const x = new Date(ms);
  return x.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(x.getUTCFullYear() === new Date().getUTCFullYear() ? {} : { year: "numeric" }), timeZone: "UTC" });
};
function saysOf(r: TRow, tab: CoTab, icp: Me["icp"]): Says {
  const h = fracHires(r.i.c);
  if (tab === "friendly" && h.n) return { head: hiredSay(h.n), sig: null, day: null, frac: false, line: hiredLine(h) };
  const sig = r.sig ?? sigOf(r.hire, r.said, false);
  // The day the table shows is the one it sorts by (filters.ts dayOf).
  const day = rowDay(r) || null;
  // "3 Sales roles": a team being hired, never one job.
  const team = r.role ? /^(\d+) .+ roles$/.test(r.role.title) : false;
  const hiring = !r.role ? null : `Hiring ${team ? r.role.title : hireSay(r.role.title, r.role.work, (t) => aAn(t).split(" ")[0])}`;
  if (r.hire && r.role) return { head: hiring, sig: "hiring", day, frac: !team && /fractional/i.test(`${r.role.title} ${r.role.work ?? ""}`), line: null };
  const match = () => W.matches(icp ? metOn(icp, coFitFacts(r.i.c)) : []);
  if (r.said) return { head: sigHead(r.said) || match(), sig, day, frac: false, line: null };
  // Only somebody the member knows who is there now, by the way in Merlin has.
  if (sig === "fit") return { head: r.ways?.at ? W.fits : hiring ?? match(), sig, day, frac: false, line: null };
  if (hiring) return { head: hiring, sig: null, day, frac: false, line: null };
  if (h.n) return { head: hiredSay(h.n), sig: null, day: null, frac: false, line: null };
  return { head: null, sig: null, day: null, frac: false, line: null };
}
const facts = (r: TRow): string => {
  const size = shown(r.i.c.cells.employees);
  // A locked company is called by its industry already: its place says more.
  return [r.i.c.hidden && !r.i.c.shownName ? place(r) : shown(r.i.c.cells.industry), size ? `${withCommas(size)} people` : null].filter(Boolean).join(" \u00b7 ");
};
const place = (r: TRow): string | null => regionOf(r.i.c) ?? shown(r.i.c.cells.hq) ?? countryOf(r.i.c);

const Star = () => (
  <span className="cg3-star" role="img" aria-label={W.friendly} title={W.friendly}>
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="m12 2 2.9 6.6 7.1.7-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.3l7.1-.7z" />
    </svg>
  </span>
);

/* ---------- a company's own link and its one button ---------- */
interface RowActs {
  open: (r: TRow) => void;
  write: (r: TRow) => void;
  unlocked: (r: TRow) => void;
}
function CoLink({ r, s, acts }: { r: TRow; s: number; acts: RowActs }) {
  return (
    <a
      className="cg3-co"
      href={`?c=${encodeURIComponent(r.i.c.id)}`}
      onClick={(e) => {
        if (!ownClick(e)) return;
        e.preventDefault();
        acts.open(r);
      }}
    >
      <CoLogo i={r.i} s={s} />
      <b>{coTitle(r.i)}</b>
    </a>
  );
}
function CoButton({ r, tab, acts, short, className = "cg3-btn" }: { r: TRow; tab: CoTab; acts: RowActs; short?: boolean; className?: string }) {
  const c = useApp();
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  const { i } = r;
  const name = coTitle(i);
  const openIt = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (await ui.unlock({ entity: "company", id: i.c.id, field: "identity" })) acts.unlocked(r);
    } finally {
      setBusy(false);
    }
  };
  const unlock = short ? W.unlockShort : W.unlock;
  if (i.c.hidden && !i.c.empty) {
    if (lockedPairOn(c.me, !!ui.fitsLocked?.(i.c.id))) return <LockedPairCell id={i.c.id} className={className} label={unlock} />;
    if (proOpensUsed(c.me))
      return (
        <button type="button" className={className} disabled title={cappedCount(c.me.proOpens?.of)} aria-label={cappedCount(c.me.proOpens?.of)} data-capped>
          {CAPPED_SHORT}
        </button>
      );
  }
  if (i.c.hidden) {
    return (
      <button type="button" className={className} disabled={busy} aria-busy={busy || undefined} aria-label={`${unlock}: ${name}`} onClick={() => void openIt()} data-co-act="open">
        {unlock}
      </button>
    );
  }
  // Opportunities and Hiring Now are the companies to write to. The other tabs are to look at.
  const write = tab === "opps" || tab === "hiring";
  return (
    <button type="button" className={className} aria-label={`${write ? W.write : W.view}: ${name}`} onClick={() => (write ? acts.write(r) : acts.open(r))} data-co-act={write ? "draft" : "view"}>
      {write ? (short ? W.writeShort : W.write) : W.view}
    </button>
  );
}

function CoCard({ r, tab, acts, flash }: { r: TRow; tab: CoTab; acts: RowActs; flash?: boolean }) {
  const icp = useApp().me.icp;
  const s = saysOf(r, tab, icp);
  const f = facts(r);
  return (
    <article className={`cg3-card${flash ? " row-flash" : ""}`} style={{ "--cg3-c": s.sig ? SIG_SAY[s.sig].c : NO_SIG } as CSSProperties} data-row={r.i.c.id} data-sig={s.sig ?? undefined}>
      <header>
        <CoLink r={r} s={34} acts={acts} />
        {fracHires(r.i.c).n > 0 && <Star />}
      </header>
      {s.head && <h2>{s.head}</h2>}
      {(s.line ?? f) && <p>{s.line ?? f}</p>}
      <CoButton r={r} tab={tab} acts={acts} />
    </article>
  );
}

/* ---------- the first opportunity ---------- */
const spark = (x: number, y: number, r: number) => `M${x} ${y - r}q${r * 0.14} ${r * 0.86} ${r} ${r}q${-r * 0.86} ${r * 0.14} ${-r} ${r}q${-r * 0.14} ${-r * 0.86} ${-r} ${-r}q${r * 0.86} ${-r * 0.14} ${r} ${-r}Z`;
const SPARKS: [number, number, number, string][] = [[52, 58, 13, "#f2b63a"], [530, 52, 9, "#f8d27c"], [78, 222, 8, "#c9f24d"], [520, 226, 12, "#f2b63a"], [168, 52, 12, "#f2b63a"], [456, 40, 8, "#f8d27c"], [470, 236, 12, "#f2b63a"]];
function Hero({ r, acts, onNotNow, busy }: { r: TRow; acts: RowActs; onNotNow: () => void; busy: boolean }) {
  const icp = useApp().me.icp;
  const s = saysOf(r, "opps", icp);
  return (
    <section className="cg3-hero" data-hero={r.i.c.id} data-sig={s.sig ?? undefined}>
      <div className="cg3-say">
        <span className="cg3-who">
          <CoLink r={r} s={44} acts={acts} />
          {fracHires(r.i.c).n > 0 && <Star />}
        </span>
        <h2>{s.head}</h2>
        {s.frac ? (
          <p>
            <b>{W.asking}</b> &ldquo;{ASK_FRACTIONAL}&rdquo;
          </p>
        ) : (
          facts(r) && <p>{facts(r)}</p>
        )}
        <div className="cg3-acts">
          <CoButton r={r} tab="opps" acts={acts} className="cg3-go" />
          <button type="button" className="cg3-ln" disabled={busy} onClick={onNotNow}>
            {W.notNow}
          </button>
        </div>
      </div>
      <div className="cg3-art" aria-hidden="true">
        <svg viewBox="0 0 580 280" preserveAspectRatio="xMidYMid slice">
          <rect width="580" height="280" fill="#1d6a7a" />
          <circle cx="290" cy="140" r="240" fill="#22727f" />
          <circle cx="290" cy="140" r="165" fill="#2b7d8b" />
          <circle cx="290" cy="140" r="96" fill="#3b8d9a" />
          {SPARKS.map(([x, y, z, f]) => (
            <path key={`${x}-${y}`} d={spark(x, y, z)} fill={f} />
          ))}
        </svg>
        <span className="cg3-tile">
          <CoLogo i={r.i} s={72} />
        </span>
      </div>
    </section>
  );
}

/* ---------- filters ---------- */
function Pop({ label, on, children, end, className = "cg3-f" }: { label: string; on?: boolean; children: (close: () => void) => ReactNode; end?: boolean; className?: string }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" className={`${className}${on ? " on" : ""}`} aria-haspopup="dialog" aria-expanded={!!at} onClick={(e) => setAt(at ? null : e.currentTarget)}>
        {label}
        <svg viewBox="0 0 10 8" width="10" height="8" aria-hidden="true">
          <path d="M0 0h10L5 8z" fill="currentColor" />
        </svg>
      </button>
      {at && (
        <Anchored anchor={at} width={280} align={end ? "end" : "start"} onClose={() => setAt(null)} role="dialog" label={label} className="cg3-pop">
          {children(() => setAt(null))}
        </Anchored>
      )}
    </>
  );
}
function Opt({ l, on, many, go }: { l: string; on: boolean; many?: boolean; go: () => void }) {
  return (
    <button type="button" role={many ? "checkbox" : "radio"} aria-checked={on} className="cg3-opt" onClick={go}>
      <span aria-hidden="true">{on ? "\u2713" : ""}</span>
      {l}
    </button>
  );
}
function Many({ label, of, on, set, end }: { label: string; of: readonly string[]; on: readonly string[]; set: (x: string[]) => void; end?: boolean }) {
  const all = [...new Set([...of, ...on])];
  if (!all.length) return null;
  return (
    <Pop label={on.length ? `${label}: ${on.length === 1 ? withCommas(on[0]) : on.length}` : label} on={!!on.length} end={end}>
      {() => (
        <div className="cg3-opts" role="group" aria-label={label}>
          {all.map((x) => (
            <Opt key={x} many l={label === W.size ? withCommas(x) : x} on={on.includes(x)} go={() => set(on.includes(x) ? on.filter((y) => y !== x) : [...on, x])} />
          ))}
        </div>
      )}
    </Pop>
  );
}
function One<T extends string | number>({ label, of, on, set, end, always }: { label: string; of: readonly { k: T | null; l: string }[]; on: T | null; set: (x: T | null) => void; end?: boolean; always?: boolean }) {
  const now = of.find((x) => x.k === on);
  const picked = on !== null && !!now;
  return (
    <Pop label={picked || always ? `${label}: ${now?.l ?? of[0].l}` : label} on={picked && !always} end={end}>
      {(close) => (
        <div className="cg3-opts" role="radiogroup" aria-label={label}>
          {of.map((x) => (
            <Opt key={String(x.k)} l={x.l} on={x.k === on} go={() => (set(x.k === on && !always ? null : x.k), close())} />
          ))}
        </div>
      )}
    </Pop>
  );
}

/* ---------- the table ---------- */
function Knows({ r }: { r: TRow }) {
  const people = r.warm?.people ?? [];
  const first = people.length ? people : r.warm?.person ? [r.warm.person] : [];
  const n = Math.max(r.ways?.n ?? 0, first.length);
  if (!n) return null;
  return (
    <span className="cg3-faces" title={first.length ? first.map((p) => p.name).join(", ") : undefined}>
      {first.slice(0, 2).map((p) => (
        <Av key={p.key} name={p.name} s={30} />
      ))}
      {!first.length && <Av name="" s={30} hid />}
      {n > Math.max(1, Math.min(2, first.length)) && <em>+{n - Math.max(1, Math.min(2, first.length))}</em>}
      <span className="sr-only">{first.length ? first.map((p) => p.name).join(", ") : plural(n, "way in", "ways in")}</span>
    </span>
  );
}
const ell = (x: string | null) => (x ? <span className="cg3-ell" title={x}>{x}</span> : null);
function CoTable({ rows, tab, acts, cols, f, onSort, flashId, mine, name }: { rows: TRow[]; tab: CoTab; acts: RowActs; cols: readonly string[]; f: CoFilters; onSort: (k: Order) => void; flashId: string | null; mine: string | null; name: string }) {
  const icp = useApp().me.icp;
  const heads = HEADS.filter((h) => h.k === "company" || cols.includes(h.k));
  const extra = EXTRA.filter((x) => cols.includes(x.id));
  const cells = extra.length ? rowsFor("companies", rows.map((r) => r.i)) : [];
  return (
    <div className="cg3-tw">
      <div className="cg3-scroll" tabIndex={0} role="region" aria-label={name}>
        <table>
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h.k} scope="col" aria-sort={h.sort && f.sort === h.sort ? ((h.sort === "date" || h.sort === "people") === !f.rev ? "descending" : "ascending") : undefined}>
                  {h.sort ? (
                    <button type="button" onClick={() => onSort(h.sort!)}>
                      {h.l}
                      {f.sort === h.sort && <span aria-hidden="true">{(h.sort === "date" || h.sort === "people") === !f.rev ? "\u25be" : "\u25b4"}</span>}
                    </button>
                  ) : (
                    h.l
                  )}
                </th>
              ))}
              {extra.map((x) => (
                <th key={x.id} scope="col" title={x.tip}>
                  {x.label}
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, at) => {
              const s = saysOf(r, tab, icp);
              const c = r.i.c;
              const td: Record<string, ReactNode> = {
                what: s.head ? (
                  <i style={{ background: s.sig ? SIG_SAY[s.sig].c : NO_SIG }} title={s.head}>
                    {W.matchesShort(s.head)}
                  </i>
                ) : null,
                date: shortDay(s.day),
                industry: ell(shown(c.cells.industry)),
                people: ((x) => (x ? withCommas(x) : null))(shown(c.cells.employees)),
                place: ell(place(r)),
                know: <Knows r={r} />,
              };
              return (
                <tr key={c.id} data-row={c.id} data-sig={s.sig ?? undefined} className={flashId === c.id ? "row-flash" : undefined}>
                  <td>
                    <span className="cg3-cell">
                      <CoLink r={r} s={32} acts={acts} />
                      {fracHires(c).n > 0 && <Star />}
                    </span>
                  </td>
                  {heads.slice(1).map((h) => (
                    <td key={h.k}>{td[h.k]}</td>
                  ))}
                  {extra.map((x) => (
                    <td key={x.id}>{companyCell(x.id, cells[at], mine)}</td>
                  ))}
                  <td>
                    <CoButton r={r} tab={tab} acts={acts} short />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The next step at a company, read when it is asked for: never a read a card. */
function NoteSheet({ id, onClose }: { id: string; onClose: () => void }) {
  return <NextStepSheet id={id} rec={useRecord(id)} onClose={onClose} />;
}
const NO_ONE: ReadonlySet<string> = new Set();

/** Under a short list: companies that hired a fractional before. */
function MoreFriendly({ not, acts, ask, page, onAll }: { not: ReadonlySet<string>; acts: RowActs; ask: TargetsAsk; page: Parameters<typeof useTargetsPages>[1]; onAll: () => void }) {
  const pg = useTargetsPages(ask, page);
  const rows = pg.rows.filter((r) => !not.has(r.i.c.id)).slice(0, 8);
  if (!rows.length) return null;
  return (
    <section className="cg3-more-f" aria-labelledby="cg3-more-h">
      <div className="cg3-h">
        <h2 id="cg3-more-h">{W.friendly}</h2>
        <button type="button" className="cg3-f" onClick={onAll}>
          {W.seeAll}
        </button>
      </div>
      <div className="cg3-grid" data-n={Math.min(4, rows.length)}>
        {rows.map((r) => (
          <CoCard key={r.i.c.id} r={r} tab="friendly" acts={acts} />
        ))}
      </div>
    </section>
  );
}

/* ---------- the filters as the page's place keeps them ---------- */
const pack = (f: CoFilters, h: HiredAsk): string[] => Object.entries({ ...f, ...h }).flatMap(([k, v]) => (v === undefined ? [] : Array.isArray(v) ? v.map((x) => `${k}:${x}`) : [`${k}:${v === true ? 1 : v}`]));
function unpack(words: readonly string[]): { f: CoFilters; hired: HiredAsk } {
  const got: Record<string, string[]> = {};
  for (const w of words) ((i) => i > 0 && (got[w.slice(0, i)] ??= []).push(w.slice(i + 1)))(w.indexOf(":"));
  const one = (k: string) => got[k]?.[0];
  const a = targetsAsk({ tab: "friendly", f: { sig: one("sig"), industry: got.industry, size: got.size, place: got.place, know: one("know"), sort: one("sort"), rev: !!one("rev") }, repeat: one("repeat"), fn: one("fn"), kind: one("kind"), months: one("months") });
  return { f: a.f ?? {}, hired: a.hired ?? {} };
}

/* ---------- a saved view ---------- */
interface Kept {
  t: CoTab;
  f: CoFilters;
  h?: HiredAsk;
  q?: string;
}
const viewOf = (raw: string | null): (Kept & { q: string }) | null => {
  try {
    const x = JSON.parse(raw ?? "") as Partial<Kept>;
    const t = CO_TABS.find((y) => y.k === x.t)?.k;
    if (!t) return null;
    const a = targetsAsk({ tab: t, q: x.q, f: x.f ?? {}, repeat: x.h?.repeat ? "1" : null, fn: x.h?.fn, kind: x.h?.kind, months: x.h?.months ? String(x.h.months) : null });
    return { t, f: a.f!, ...(a.hired ? { h: a.hired } : {}), q: a.q };
  } catch {
    return null;
  }
};
/** What the full table and the weekly email can follow of a view: an open role at companies like these. */
const filtersOf = (k: Kept, choices: CoChoices | undefined): Filters => {
  const places = k.f.place ?? [];
  const countries = new Set(["United States", ...(choices?.place ?? []).filter((x) => /^(?:Canada|United Kingdom|Australia|Germany|France|India|Ireland|Netherlands|Spain|Israel|Singapore|Sweden|Switzerland)$/.test(x))]);
  return { ...EMPTY_FILTERS, industry: k.f.industry ?? [], employees: k.f.size ?? [], country: places.filter((x) => countries.has(x)), region: places.filter((x) => !countries.has(x)) };
};
const mailable = (k: Kept): boolean => (k.t === "hiring" || k.t === "all") && !k.f.sig && !k.f.know && !k.f.place?.length && !!(k.f.industry || k.f.size);
const nameOf = (k: Kept): string => [CO_TABS.find((x) => x.k === k.t)!.l, k.f.sig ? SIG_SAY[k.f.sig].l : null, ...(k.f.industry ?? []), ...(k.f.size ?? []).map((x) => `${withCommas(x)} people`), ...(k.f.place ?? []), k.h?.fn].filter(Boolean).slice(0, 4).join(", ");

export function CompaniesPage({ onTable }: { onTable: () => void }) {
  const c = useApp();
  const icp = c.me.icp;
  const ui = useUi();
  const toast = useToast();
  useUi3Head([], "Companies");
  const { me } = c;
  useEffect(() => store.set("co_new", "1"), []);

  // Watching is the table's "following" view: ?v=following (the bell, an email) opens it here.
  const [tab, setTabRaw] = usePlace<CoTab>("co.tab2", () => (c.table.tab === "following" ? "watching" : "opps"), { home: "opps", ok: (x) => CO_TABS.some((t) => t.k === x) });
  // Kept with the page (ui/place.ts keeps short words): "industry:Software", "repeat:1".
  const [words, setWords] = usePlace<string[]>("co.f", [], { home: [] });
  const { f, hired } = useMemo(() => unpack(words), [words]);
  const setF = (x: CoFilters) => setWords((w) => pack(x, unpack(w).hired));
  const setHired = (x: HiredAsk) => setWords((w) => pack(unpack(w).f, x));
  const clear = () => (setF({}), setHired({}), c.table.setQuery(""));
  const setTab = (k: CoTab) => {
    // A tab opens whole: a filter of the last one would leave it empty for no reason on screen.
    if (k !== tab) (setF({}), setHired({}));
    setTabRaw(k);
    if (k === "watching" && c.table.tab !== "following") c.table.setTab("following");
    else if (k !== "watching" && c.table.tab === "following") c.table.setTab("all");
  };
  useEffect(() => {
    if (c.table.tab === "following" && tab !== "watching") setTabRaw("watching");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.table.tab]);
  // A saved view, opened from Home, Alerts or here.
  useEffect(() => {
    const take = () => {
      if (!askedCoView()) return;
      const v = viewOf(takeCoView());
      if (!v) return;
      setTabRaw(v.t);
      setF(v.f);
      setHired(v.h ?? {});
      c.table.setQuery(v.q);
    };
    take();
    return onTargetsMode(take);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [face, setFaceRaw] = useState<Face>(() => (store.get(`co_face_${me.id}`) === "table" ? "table" : "cards"));
  const setFace = (x: Face) => (setFaceRaw(x), store.set(`co_face_${me.id}`, x));
  const [cols, setColsRaw] = useState<string[]>(() => {
    try {
      const x = JSON.parse(store.get(`co_cols_${me.id}`) ?? "") as unknown;
      if (Array.isArray(x)) return x.filter((y): y is string => typeof y === "string");
    } catch {
      /* none kept */
    }
    return DRAWN;
  });
  const setCols = (x: string[]) => (setColsRaw(x), store.set(`co_cols_${me.id}`, JSON.stringify(x)));

  const q = c.table.query;
  const ask = useMemo(
    () => targetsAsk({ tab, q, f, repeat: hired.repeat ? "1" : null, fn: hired.fn, kind: hired.kind, months: hired.months ? String(hired.months) : null }),
    [tab, q, f, hired],
  );
  const listKey = JSON.stringify(ask);
  const [drew, setDrew] = useMore("co.rows2", listKey, PAGE);
  const inPipe = useTargetIds(true);
  const pipe = usePipeline(false).view;
  const pageOpts = { first: drew, me, byId: c.byId, changed: c.view?.version, pipe, inPipe };
  const pg = useTargetsPages(ask, pageOpts);
  const loading = pg.loading || pg.pending;
  const counts = pg.counts;
  useEffect(() => void (!loading && pg.rows.length > drew && setDrew(pg.rows.length)), [loading, pg.rows.length, drew, setDrew]);
  const endRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef(pg.more);
  moreRef.current = pg.more;
  const hasMore = pg.next != null;
  /** The last 50 had no card to show: the next ones come at a tap, never by themselves. */
  const dry = useRef(false);
  useEffect(() => {
    const el = endRef.current;
    if (!el || !hasMore || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && !dry.current && moreRef.current(), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, pg.rows.length]);

  // Said Not now just now: gone at once, and the next answer leaves it out too.
  const [gone, setGone] = useState<ReadonlySet<string>>(NO_ONE);
  const rows = gone.size && tab === "opps" ? pg.rows.filter((r) => !gone.has(r.i.c.id)) : pg.rows;
  // On All, a company with nothing on file is a row in the table and never a card.
  const cardRows = useMemo(() => (tab === "all" ? rows.filter((r) => saysOf(r, tab, icp).head) : rows), [rows, tab, icp]);
  const lastDry = face === "cards" && tab === "all" && rows.length > 0 && !rows.slice(-PAGE).some((r) => saysOf(r, tab, icp).head);
  dry.current = lastDry;
  const { flashId, flash } = useFlashRow("targets", rows.length > 0);
  const [note, setNote] = useState<string | null>(null);
  const acts: RowActs = {
    open: (r) => (markOpened("targets", r.i.c.id), c.openCompany(r.i.c.id)),
    write: (r) => setNote(r.i.c.id),
    unlocked: (r) => flash(r.i.c.id),
  };
  const [saying, setSaying] = useState(false);
  const back = (id: string) => setGone((s) => new Set([...s].filter((x) => x !== id)));
  const notNow = async (r: TRow) => {
    const id = r.i.c.id;
    setSaying(true);
    setGone((s) => new Set([...s, id]));
    const x = await ui.act({ type: "move", id, op: "snooze", gone: true }, { quiet: true, silentError: true });
    setSaying(false);
    if (!x.ok) return void (back(id), toast(x.message || "That didn't save. Try again.", true));
    void loadPaths(true);
    pg.retry();
    toast("Removed from your list.", false, {
      action: {
        label: "Undo",
        onClick: () =>
          void ui.act({ type: "move", id, op: "undo" }, { quiet: true, silentError: true }).then((u) => {
            if (!u.ok) return toast(u.message || "That didn't save. Try again.", true);
            back(id);
            void loadPaths(true);
            pg.retry();
          }),
      },
    });
  };

  const on = narrows(ask.f) || !!ask.hired || !!ask.q;
  const n = pg.ready ? pg.total : null;
  // The chips and what the filters offer stay as they were while a filter's own answer is on its way.
  const lastCounts = useRef<{ tab: CoTab; sigs: NonNullable<typeof counts>["sigs"]; choices: CoChoices | undefined } | null>(null);
  if (pg.ready && counts) lastCounts.current = { tab, sigs: counts.sigs, choices: counts.choices };
  const kept = lastCounts.current?.tab === tab ? lastCounts.current : undefined;
  const sigs = kept?.sigs;
  const chips = SIGS.filter((k) => (sigs ? sigs[k] !== 0 : false) || f.sig === k);
  const ch = kept?.choices;
  const sort = f.sort ?? "fit";
  const set = (x: Partial<CoFilters>) => setF(coFilters({ ...f, ...x }));
  const onSort = (k: Order) => set(f.sort === k ? (f.rev ? { sort: undefined, rev: undefined } : { rev: true }) : { sort: k, rev: undefined });
  const asTable = face === "table" || (rows.length > 0 && !cardRows.length);
  // The first one with something dated leads: a fit alone only when there is nothing else.
  const lead = face === "cards" && tab === "opps" && !loading ? (rows.find((r) => r.sig && r.sig !== "fit") ?? rows[0]) : undefined;
  const rest = lead ? cardRows.filter((r) => r !== lead) : cardRows;
  const few = tab === "opps" && face === "cards" && !loading && !on && !hasMore && rows.length < FEW;
  const friendlyAsk = useMemo(() => targetsAsk({ tab: "friendly", f: {} }), []);
  const oppIds = useMemo(() => new Set(rows.map((r) => r.i.c.id)), [rows]);
  const empty = !loading && !pg.failed && !rows.length ? emptySay(tab, on) : null;
  // Beside Columns (Sort, on cards), where the other ways to see the list are.
  const barred = !(empty && !on);
  const full = (
    <button type="button" className="cg3-f cg3-desk" onClick={onTable}>
      {W.full}
    </button>
  );
  const tabName = CO_TABS.find((x) => x.k === tab)!.l;
  const repeat = !!ask.hired?.repeat && n !== null && !ask.hired.fn && !ask.hired.kind && !ask.hired.months && !narrows(ask.f) && !ask.q;

  /* A view of this page, kept by name. */
  const [saveOpen, setSaveOpen] = useState(false);
  const here: Kept = { t: tab, f: ask.f ?? {}, ...(ask.hired ? { h: ask.hired } : {}), ...(ask.q ? { q: ask.q } : {}) };
  const views = (me.savedViews ?? []).flatMap((v) => ((x) => (x ? [{ v, x }] : []))(viewOf(new URLSearchParams(v.place ?? "").get("co"))));
  const askSave = () => {
    const cap = me.plan?.limits.savedViews;
    if (cap != null && me.onboarded && (me.savedViews ?? []).length >= cap) return openPlans("views");
    setSaveOpen(true);
  };
  const save = async (name: string, email: boolean) => {
    const filters = filtersOf(here, ch);
    const where = `${absolutePlace({ t: "companies", v: tab === "hiring" ? "hiring" : tab === "watching" ? "following" : "all", s: null, f: filters, q: ask.q })}&co=${encodeURIComponent(JSON.stringify(here))}`;
    const r = await ui.act({ type: "savedView", op: "save", name, email, place: where, criteria: criteriaOf(filters, null) }, { quiet: true });
    if (r.ok) toast(r.message ?? `Saved "${name}".`);
    return r.ok;
  };

  return (
    <PageShell template="list" className={`cg3 cg3-t-${tab}`}>
      <h1 className="sr-only">Companies</h1>
      <div className="cg3-top">
        <div className="cg3-tabs" role="tablist" aria-label="Companies">
          {CO_TABS.map((t) => {
            // All never says a count, nor does a tab that would say close to how many companies Merlin holds.
            const num = t.k === "all" ? null : counts?.tabs[t.k] ?? null;
            return (
              <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => setTab(t.k)} data-tab={t.k} data-count={num ?? undefined}>
                {t.l}
                {num !== null && <em>{num.toLocaleString("en-US")}</em>}
              </button>
            );
          })}
        </div>
        <div className="cg3-face" role="group" aria-label="View">
          <button type="button" className={face === "cards" ? "on" : ""} aria-pressed={face === "cards"} onClick={() => setFace("cards")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <rect x="4" y="4" width="7" height="7" rx="2" />
              <rect x="13" y="4" width="7" height="7" rx="2" />
              <rect x="4" y="13" width="7" height="7" rx="2" />
              <rect x="13" y="13" width="7" height="7" rx="2" />
            </svg>
            {W.cards}
          </button>
          <button type="button" className={face === "table" ? "on" : ""} aria-pressed={face === "table"} onClick={() => setFace("table")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            {W.table}
          </button>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="cg3-sigs" role="group" aria-label={W.allSigs}>
          <button type="button" className={f.sig ? "" : "on"} aria-pressed={!f.sig} onClick={() => set({ sig: undefined })}>
            {W.allSigs}
            {/* The chips add up to this on Opportunities: every company there is under one of them. */}
            {tab === "opps" && sigs && <em data-sigs>{SIGS.reduce((a, k) => a + (sigs[k] ?? 0), 0).toLocaleString("en-US")}</em>}
          </button>
          {chips.map((k) => (
            <button key={k} type="button" className={f.sig === k ? "on" : ""} aria-pressed={f.sig === k} style={{ background: SIG_SAY[k].c }} onClick={() => set({ sig: f.sig === k ? undefined : k })} data-sig={k} data-count={sigs?.[k] ?? undefined}>
              {SIG_SAY[k].l}
              {sigs?.[k] != null && <em>{sigs[k]!.toLocaleString("en-US")}</em>}
            </button>
          ))}
        </div>
      )}

      {repeat && <h2 className="cg3-title">{repeatHead(n!)}</h2>}
      {barred && (
      <div className="cg3-filters">
        {tab === "friendly" && (
          <>
            <button type="button" className={`cg3-f${hired.repeat ? " on" : ""}`} aria-pressed={!!hired.repeat} onClick={() => setHired({ ...hired, repeat: hired.repeat ? undefined : true } as HiredAsk)}>
              {W.repeat}
            </button>
            <One label={W.fn} of={FUNCTIONS.map((x) => ({ k: x, l: x }))} on={hired.fn ?? null} set={(x) => setHired({ ...hired, fn: x ?? undefined } as HiredAsk)} />
            <One label={W.kind} of={HIRE_KINDS.map((x) => ({ k: x, l: x }))} on={hired.kind ?? null} set={(x) => setHired({ ...hired, kind: x ?? undefined } as HiredAsk)} />
            <One label={W.last} of={LAST_SAY} on={hired.months ?? null} set={(x) => setHired({ ...hired, months: x ?? undefined } as HiredAsk)} />
          </>
        )}
        <Many label={W.industry} of={ch?.industry ?? []} on={f.industry ?? []} set={(industry) => set({ industry })} />
        <Many label={W.size} of={ch?.size ?? []} on={f.size ?? []} set={(size) => set({ size })} />
        <Many label={W.place} of={ch?.place ?? []} on={f.place ?? []} set={(x) => set({ place: x })} />
        {pg.pathsOn && <One label={W.know} of={KNOWS.map((k) => ({ k, l: KNOW_SAY[k] }))} on={f.know ?? null} set={(x) => set({ know: x ?? undefined })} />}
        {on && (
          <button type="button" className="cg3-ln" onClick={clear}>
            {W.clear}
          </button>
        )}
        <span className="cg3-rt">
          {face === "cards" ? (
            <>
              <One always end label={W.sort} of={SORT_SAY} on={sort} set={(x) => set({ sort: x === "fit" || !x ? undefined : x, rev: undefined })} />
              {full}
            </>
          ) : (
            <>
              <Pop end label={W.columns}>
                {() => (
                  <div className="cg3-opts" role="group" aria-label={W.columns}>
                    {[...HEADS.filter((h) => h.k !== "company").map((h) => ({ id: h.k, label: h.l })), ...EXTRA].map((x) => (
                      <Opt key={x.id} many l={x.label} on={cols.includes(x.id)} go={() => setCols(cols.includes(x.id) ? cols.filter((y) => y !== x.id) : [...cols, x.id])} />
                    ))}
                  </div>
                )}
              </Pop>
              {full}
              {views.length ? (
                <Pop end label={W.save}>
                  {(close) => (
                    <div className="cg3-opts">
                      {views.map(({ v }) => (
                        <button key={v.id} type="button" className="cg3-opt" onClick={() => (close(), c.table.openView(v))}>
                          <span aria-hidden="true" />
                          {v.name}
                        </button>
                      ))}
                      <button type="button" className="cg3-btn" onClick={() => (close(), askSave())}>
                        {W.save}
                      </button>
                    </div>
                  )}
                </Pop>
              ) : (
                <button type="button" className="cg3-f" onClick={askSave}>
                  {W.save}
                </button>
              )}
            </>
          )}
        </span>
      </div>
      )}

      <div id="tp-results" tabIndex={-1} className="cg3-body" data-list-n={n ?? undefined}>
        {pg.failed ? (
          <ListFailed what="Your companies" retry={pg.retry} />
        ) : loading ? (
          <Wait line="Loading this list" retry={pg.retry} shape={face === "table" ? "table" : "cards"} />
        ) : empty ? (
          <div className="cg3-empty" data-empty>
            <h2>{empty.h}</h2>
            <button type="button" className="cg3-go" onClick={() => (empty.act === "clear" && on ? clear() : setTab("all"))}>
              {empty.act === "clear" && !on ? W.seeAll : empty.l}
            </button>
          </div>
        ) : asTable ? (
          <CoTable rows={rows} tab={tab} acts={acts} cols={cols} f={ask.f ?? {}} onSort={onSort} flashId={flashId} mine={me.function ?? null} name={tabName} />
        ) : (
          <>
            {lead && <Hero r={lead} acts={acts} busy={saying} onNotNow={() => void notNow(lead)} />}
            {rest.length > 0 && (
              <div className="cg3-grid" data-n={Math.min(4, rest.length)}>
                {rest.map((r) => (
                  <CoCard key={r.i.c.id} r={r} tab={tab} acts={acts} flash={flashId === r.i.c.id} />
                ))}
              </div>
            )}
          </>
        )}
        {!loading && hasMore && (
          <div className="cg3-more" ref={endRef}>
            <button type="button" className="cg3-f" disabled={pg.busy} aria-busy={pg.busy || undefined} onClick={pg.more}>
              {pg.busy ? "Loading 50 more" : n !== null ? `Show ${Math.min(PAGE, Math.max(1, n - pg.rows.length))} more` : W.more}
            </button>
            {pg.moreFailed && <span role="alert">{failedBusy() ? BUSY_WORDS : "The next companies didn't load. Try again."}</span>}
          </div>
        )}
        {few && <MoreFriendly not={oppIds} acts={acts} ask={friendlyAsk} page={{ ...pageOpts, first: PAGE }} onAll={() => setTab("friendly")} />}
      </div>

      <div className="cg3-foot">
        {(counts?.hiddenN ?? 0) > 0 && (
          <span>
            {plural(counts?.hiddenN ?? 0, "company", "companies")} hidden from these lists.{" "}
            <button type="button" className="cg3-ln" onClick={() => (me.ui3Hidden ?? []).forEach((id) => void c.act(ui3Action({ ui3Hide: { id, on: false } }), { quiet: true }))}>
              Show them again
            </button>
          </span>
        )}
        {/* On a phone the row above runs off the side, so the link stays here, where a thumb finds it. */}
        <button type="button" className={`cg3-ln${barred ? " cg3-phone" : ""}`} onClick={onTable}>
          {W.full}
        </button>
      </div>
      {note && <NoteSheet id={note} onClose={() => setNote(null)} />}
      {saveOpen && <SaveViewSheet defaultName={nameOf(here)} emailOn={c.view?.email} plain={!mailable(here)} onSave={save} onClose={() => setSaveOpen(false)} />}
    </PageShell>
  );
}
