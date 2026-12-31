"use client";
/**
 * The answers' controls, one set for the interview (./Flow.tsx) and for changing a line (./Check.tsx): picks with a limit that is
 * said when it is met, a number's before and after, where figures come from, a quote, months, and page 2's lists.
 */
import { useState, type ReactNode } from "react";
import type { CaseNum, CaseSource, CaseStudy } from "@/lib/cases/types";
import { CASE_LIMITS as L, SOURCE_PICKS } from "@/lib/cases/types";
import { UNITS, unitOf, withUnitOf, type Unit } from "@/lib/cases/words";
import { WIc } from "../../icons";
import { MONTHS } from "./model";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="cst-f">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Every choice as a button. Past the limit a tap says so. */
export function Picks({ list, on, set, max, cls = "", label }: { list: readonly string[]; on: readonly string[]; set: (x: string[]) => void; max: number; cls?: string; label: string }) {
  const [full, setFull] = useState(false);
  const tap = (x: string) => {
    if (on.some((y) => same(x, y))) return setFull(false), set(on.filter((y) => !same(x, y)));
    if (max === 1) return set([x]);
    if (on.length >= max) return setFull(true);
    setFull(false);
    set([...on, x]);
  };
  return (
    <>
      <div className={`cst-ch ${cls}`} role="group" aria-label={label}>
        {list.map((x) => {
          const y = on.some((z) => same(x, z));
          return (
            <button key={x} type="button" className={y ? "on" : ""} aria-pressed={y} data-pick={x} onClick={() => tap(x)}>
              {y ? <WIc n="check" /> : null}
              <span>{x}</span>
            </button>
          );
        })}
      </div>
      {full ? (
        <p className="cst-say" role="status">
          {`Take one of your ${max} off first`}
        </p>
      ) : null}
    </>
  );
}

/** Their own words, beside the choices. */
export function Own({ v, set, label = "Something else", max = L.clause }: { v: string; set: (x: string) => void; label?: string; max?: number }) {
  return (
    <Field label={label}>
      <input className="cst-in" value={v} maxLength={max} placeholder="Type it here" onChange={(e) => set(e.target.value)} />
    </Field>
  );
}

/** A month and a year. Only the year is fine. */
export function MonthPick({ label, v, set, hide }: { label: string; v: string; set: (x: string) => void; hide?: boolean }) {
  const [y0, m0] = [/^\d{4}/.exec(v)?.[0] ?? "", /^\d{4}-(\d{2})/.exec(v)?.[1] ?? ""];
  // A month picked before its year waits here.
  const [m, setM] = useState(m0);
  const now = new Date().getFullYear();
  const mm = m0 || (y0 ? "" : m);
  return (
    <fieldset className="cst-mo">
      <legend className={hide ? "cst-sr" : ""}>{label}</legend>
      <select className="cst-in" aria-label={`${label}, month`} value={mm} onChange={(e) => (setM(e.target.value), y0 && set(e.target.value ? `${y0}-${e.target.value}` : y0))}>
        <option value="">Month</option>
        {MONTHS.map((x, i) => (
          <option key={x} value={String(i + 1).padStart(2, "0")}>
            {x}
          </option>
        ))}
      </select>
      <select className="cst-in" aria-label={`${label}, year`} value={y0} onChange={(e) => set(e.target.value ? (mm ? `${e.target.value}-${mm}` : e.target.value) : "")}>
        <option value="">Year</option>
        {Array.from({ length: 40 }, (_, i) => String(now - i)).map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </fieldset>
  );
}

/* ---------- numbers ---------- */

/** A number while it is typed: the values without their unit. */
export interface NumDraft {
  k: string;
  b: string;
  a: string;
  unit: Unit;
  /** The label is theirs to type. */
  own?: boolean;
  src?: CaseSource;
  change?: string;
  noBefore?: boolean;
  /** The dates said with them. */
  was?: string;
  when?: string;
}
export const draftOf = (n: CaseNum): NumDraft => {
  const [b, a] = [unitOf(n.before, n.k), unitOf(n.after, n.k)];
  return { k: n.k, b: b.v, a: a.v, unit: n.after ? a.unit : b.unit, own: true, ...(n.src ? { src: n.src } : {}), ...(n.change ? { change: n.change } : {}), ...(n.noBefore ? { noBefore: true } : {}), ...(n.was ? { was: n.was } : {}), ...(n.when ? { when: n.when } : {}) };
};
export const numOf = (d: NumDraft): CaseNum => {
  const after = withUnitOf(d.a, d.unit, d.k);
  return { k: d.k.trim(), before: withUnitOf(d.b, d.unit, d.k), after, ...(d.change && !after ? { change: d.change } : {}), ...(d.src ? { src: d.src } : {}), ...(d.noBefore && !d.b.trim() ? { noBefore: true as const } : {}), ...(d.was?.trim() ? { was: d.was.trim() } : {}), ...(d.when?.trim() ? { when: d.when.trim() } : {}) };
};

export function NumRow({ d, set, off, focus }: { d: NumDraft; set: (x: NumDraft) => void; off?: () => void; focus?: "b" }) {
  const box = (k: "b" | "a", t: string) => (
    <label>
      <small>{t}</small>
      <input className={`cst-nb${d[k].length > 4 ? " lo" : ""}`} value={d[k]} maxLength={L.num} inputMode="text" autoComplete="off" autoFocus={focus === k} placeholder="0" aria-label={`${d.k || "Number"}, ${t.toLowerCase()}`} onChange={(e) => set({ ...d, [k]: e.target.value, ...(k === "a" ? { change: undefined } : { noBefore: undefined }) })} />
    </label>
  );
  return (
    <div className="cst-nr" data-num={d.k}>
      <div className="cst-nk">
        {d.own ? <input className="cst-in" value={d.k} maxLength={L.numLabel} placeholder="What it measures" aria-label="What the number measures" onChange={(e) => set({ ...d, k: e.target.value })} /> : <b>{d.k}</b>}
        {off ? (
          <button type="button" className="cst-x" aria-label={`Take out ${d.k || "this number"}`} onClick={off}>
            <WIc n="x" />
          </button>
        ) : null}
      </div>
      <div className="cst-nv">
        {box("b", "Before")}
        <i aria-hidden="true">→</i>
        {box("a", "After")}
        <label>
          <small>Unit</small>
          <select className="cst-un" value={d.unit} aria-label={`${d.k || "Number"}, unit`} onChange={(e) => set({ ...d, unit: e.target.value as Unit })}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      </div>
      {d.was !== undefined || d.when !== undefined ? (
        <div className="cst-2">
          {d.was === undefined ? null : (
            <Field label="When the before was">
              <input className="cst-in" value={d.was} maxLength={L.when} onChange={(e) => set({ ...d, was: e.target.value })} />
            </Field>
          )}
          {d.when === undefined ? null : (
            <Field label={d.change ? "When it changed" : "When the after was"}>
              <input className="cst-in" value={d.when} maxLength={L.when} onChange={(e) => set({ ...d, when: e.target.value })} />
            </Field>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Where figures come from. One an app gave keeps its own words until the member picks another. */
export function SourcePick({ v, set, title = "Where the numbers come from" }: { v: CaseSource | undefined; set: (x: CaseSource) => void; title?: string }) {
  return (
    <div data-source>
      <h3 className="cst-h3">{title}</h3>
      <Picks cls="pill" label={title} list={SOURCE_PICKS.map((x) => x.t)} on={SOURCE_PICKS.filter((x) => x.k === v?.kind).map((x) => x.t)} max={1} set={([x]) => x && set({ kind: SOURCE_PICKS.find((y) => y.t === x)!.k })} />
    </div>
  );
}

/* ---------- a quote ---------- */

export interface QuoteDraft {
  text: string;
  by: string;
  title: string;
}
export function QuoteFields({ q, set, by = "Their name" }: { q: QuoteDraft; set: (x: QuoteDraft) => void; by?: string }) {
  return (
    <>
      <textarea className="cst-in cst-tall" value={q.text} maxLength={L.quote} rows={4} aria-label="What they said" placeholder="Their exact words" onChange={(e) => set({ ...q, text: e.target.value })} />
      <div className="cst-2">
        <Field label="Who said it">
          <input className="cst-in" value={q.by} maxLength={60} placeholder={by} autoComplete="off" onChange={(e) => set({ ...q, by: e.target.value })} />
        </Field>
        <Field label="Their title">
          <input className="cst-in" value={q.title} maxLength={60} placeholder="CEO" autoComplete="off" onChange={(e) => set({ ...q, title: e.target.value })} />
        </Field>
      </div>
    </>
  );
}

/* ---------- page 2 ---------- */

export interface ChartDraft {
  kind: "year" | "month" | "share";
  label: string;
  points: { l: string; t: string }[];
  keys: [string, string];
  src?: CaseSource;
}
const KINDS = [
  { k: "year", t: "By year" },
  { k: "month", t: "By month" },
  { k: "share", t: "Before and after shares" },
] as const;
export const chartOut = (d: ChartDraft) => {
  const pts = d.points.filter((p) => p.t.trim());
  return !d.label.trim() || pts.length < 2 ? null : { kind: d.kind, label: d.label, src: d.src, ...(d.kind === "share" ? { keys: d.keys, points: pts.map((p) => ({ l: p.l, v: Number(p.t.replace("%", "").trim()) })) } : { points: pts }) };
};
export function ChartFields({ d, set, start }: { d: ChartDraft; set: (x: ChartDraft) => void; start: (k: ChartDraft["kind"]) => ChartDraft["points"] }) {
  const max = d.kind === "month" ? L.months : L.years;
  const put = (i: number, x: Partial<{ l: string; t: string }>) => set({ ...d, points: d.points.map((p, j) => (j === i ? { ...p, ...x } : p)) });
  const next = () => {
    const l = d.points[d.points.length - 1]?.l ?? "";
    if (d.kind === "year") return String(Number(l || new Date().getFullYear() - 1) + 1);
    const x = new Date(Date.UTC(Number(l.slice(0, 4)), Number(l.slice(5, 7)), 1));
    return x.toISOString().slice(0, 7);
  };
  return (
    <>
      <Picks cls="pill" label="The kind of figures" list={KINDS.map((x) => x.t)} on={KINDS.filter((x) => x.k === d.kind).map((x) => x.t)} max={1} set={([x]) => ((k) => x && k !== d.kind && set({ ...d, kind: k, points: start(k) }))(KINDS.find((y) => y.t === x)?.k ?? "year")} />
      <Field label="What the figures show">
        <input className="cst-in" value={d.label} maxLength={L.chartLabel} placeholder={d.kind === "share" ? "Who closed the deals" : "New-client revenue"} onChange={(e) => set({ ...d, label: e.target.value })} />
      </Field>
      {d.kind === "share" ? (
        <>
          <div className="cst-2">
            {[0, 1].map((i) => (
              <Field key={i} label={i ? "The other side" : "One side"}>
                <input className="cst-in" value={d.keys[i]} maxLength={40} placeholder={i ? "The team" : "The founder"} onChange={(e) => set({ ...d, keys: (i ? [d.keys[0], e.target.value] : [e.target.value, d.keys[1]]) as [string, string] })} />
              </Field>
            ))}
          </div>
          <div className="cst-2">
            {d.points.map((p, i) => (
              <Field key={p.l} label={`${d.keys[0] || "One side"}, ${p.l.toLowerCase()}`}>
                <input className="cst-in" value={p.t} inputMode="decimal" placeholder="90%" onChange={(e) => put(i, { t: e.target.value })} />
              </Field>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="cst-ys">
            {d.points.map((p, i) => (
              <div key={i}>
                <input className="cst-yl" type={d.kind === "month" ? "month" : "text"} inputMode={d.kind === "year" ? "numeric" : undefined} maxLength={7} value={p.l} aria-label={d.kind === "month" ? `Month ${i + 1}` : `Year ${i + 1}`} onChange={(e) => put(i, { l: e.target.value })} />
                <input className="cst-in" value={p.t} maxLength={L.num} placeholder="$1.9M" aria-label={`Figure for ${p.l}`} onChange={(e) => put(i, { t: e.target.value })} />
              </div>
            ))}
          </div>
          {d.points.length < max ? (
            <button type="button" className="m-btn m-btn-secondary cst-add" onClick={() => set({ ...d, points: [...d.points, { l: next(), t: "" }] })}>
              <WIc n="plus" /> {d.kind === "month" ? "Add a month" : "Add a year"}
            </button>
          ) : (
            <p className="cst-say">{d.kind === "month" ? `The chart holds ${max} months` : `The chart holds ${max} years`}</p>
          )}
        </>
      )}
      <SourcePick v={d.src} set={(src) => set({ ...d, src })} title="Where the figures come from" />
    </>
  );
}

export function OwnedFields({ list, v, set }: { list: readonly string[]; v: { name: string; detail: string }[]; set: (x: { name: string; detail: string }[]) => void }) {
  const [own, setOwn] = useState("");
  const names = v.map((x) => x.name);
  const all = [...list, ...names.filter((x) => !list.some((y) => same(x, y)))];
  const add = () => {
    const t = own.trim();
    if (!t || names.some((x) => same(x, t)) || v.length >= L.owned) return;
    set([...v, { name: t, detail: "" }]);
    setOwn("");
  };
  return (
    <>
      <Picks cls="pill" label="What you owned" list={all} on={names} max={L.owned} set={(xs) => set(xs.map((x) => v.find((y) => same(x, y.name)) ?? { name: x, detail: "" }))} />
      {v.length < L.owned ? (
        <Field label="Something else">
          <span className="cst-inb">
            <input className="cst-in" value={own} maxLength={L.ownedName} placeholder="Type it here" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
            <button type="button" className="m-btn m-btn-secondary" disabled={!own.trim()} onClick={add}>
              Add it
            </button>
          </span>
        </Field>
      ) : null}
      {v.length ? (
        <>
          <h3 className="cst-h3">A few words on each</h3>
          <div className="cst-ow">
            {v.map((x, i) => (
              <Field key={x.name} label={x.name}>
                <input className="cst-in" value={x.detail} maxLength={L.ownedDetail} placeholder="What it looked like" onChange={(e) => set(v.map((y, j) => (j === i ? { ...y, detail: e.target.value } : y)))} />
              </Field>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}

export type Steps = NonNullable<CaseStudy["steps"]>;
export function StepsFields({ v, set }: { v: Steps; set: (x: Steps) => void }) {
  return (
    <>
      <div className="cst-dl">
        {v.map((x, i) => (
          <div key={i}>
            <MonthPick hide label={`Date ${i + 1}`} v={x.date} set={(date) => set(v.map((y, j) => (j === i ? { ...y, date } : y)))} />
            <input className="cst-in" value={x.what} maxLength={L.step} placeholder="What happened" aria-label={`What happened, ${i + 1}`} onChange={(e) => set(v.map((y, j) => (j === i ? { ...y, what: e.target.value } : y)))} />
            <button type="button" className="cst-x" aria-label={`Take out date ${i + 1}`} onClick={() => set(v.filter((_, j) => j !== i))}>
              <WIc n="x" />
            </button>
          </div>
        ))}
      </div>
      {v.length < L.steps ? (
        <button type="button" className="m-btn m-btn-secondary cst-add" onClick={() => set([...v, { date: v[v.length - 1]?.date ?? "", what: "" }])}>
          <WIc n="plus" /> Add a date
        </button>
      ) : (
        <p className="cst-say">{`The list holds ${L.steps} dates`}</p>
      )}
    </>
  );
}
