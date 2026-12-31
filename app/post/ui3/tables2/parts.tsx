"use client";

/**
 * What People and Seats share as tables or cards (RN_TABLES2): the tabs, the face switch, the chips, the table with its
 * tick boxes, the dark bar for the rows picked, the Tools menu, and a window in the middle of the screen. The look is the
 * Companies page's (../companies/companies.css); what is new here is in tables2.css.
 */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import type { FactRef } from "../../model";
import type { CoInfo, Row } from "../../model";
import { SortHeader, type Sorter } from "../../../ui/sortable";
import { AskBar } from "../../AskBar";
import { proOpensUsed } from "../../display";
import { store } from "../../hooks";
import { LockedPairCell, lockedPairOn } from "../../LockedPair";
import { useApp } from "../../shell/pages";
import { useUi } from "../../ui";
import { Pop, Opt } from "../companies/pops";
import { coTitle } from "../model";
import { CoLogo, ownClick } from "../parts";
import { useDialog } from "../work/parts";
import { T, type Head } from "./words";

export type Face = "table" | "cards";

/** Cards or Table, kept for this page. A table is where both start; a phone starts with cards. */
export function useFace(page: "pp" | "st", id: string): [Face, (x: Face) => void] {
  const phone = useApp().phone;
  const [face, set] = useState<Face>(() => {
    const kept = store.get(`${page}_face_${id}`);
    return kept === "table" || kept === "cards" ? kept : phone ? "cards" : "table";
  });
  return [face, (x) => (set(x), store.set(`${page}_face_${id}`, x))];
}
/** The columns on show, kept for this page: the member's own, else the drawn ones (two more on a wide screen). */
export function useCols(page: "pp" | "st", id: string, heads: readonly Head[]): [string[], (x: string[]) => void] {
  const [mine, set] = useState<string[] | null>(() => {
    try {
      const x = JSON.parse(store.get(`${page}_cols_${id}`) ?? "") as unknown;
      return Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : null;
    } catch {
      return null;
    }
  });
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1800);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1800px)");
    const f = () => setWide(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  const cols = mine ?? heads.filter((h) => h.d === "on" || (wide && h.d === "wide")).map((h) => h.k);
  return [cols, (x) => (set(x), store.set(`${page}_cols_${id}`, JSON.stringify(x)))];
}

/* ---------- the top of the page ---------- */
export function Top<K extends string>({ name, tabs, on, set, face, setFace }: { name: string; tabs: { k: K; l: string; n: number | null }[]; on: K; set: (k: K) => void; face: Face; setFace: (f: Face) => void }) {
  return (
    <div className="cg3-top">
      <div className="cg3-tabs" role="tablist" aria-label={name}>
        {tabs.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={t.k === on} className={t.k === on ? "on" : ""} onClick={() => set(t.k)} data-tab={t.k}>
            {t.l}
            {t.n !== null && <em>{t.n.toLocaleString("en-US")}</em>}
          </button>
        ))}
      </div>
      <div className="cg3-face" role="group" aria-label="View">
        <button type="button" className={face === "cards" ? "on" : ""} aria-pressed={face === "cards"} onClick={() => setFace("cards")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <rect x="4" y="4" width="7" height="7" rx="2" />
            <rect x="13" y="4" width="7" height="7" rx="2" />
            <rect x="4" y="13" width="7" height="7" rx="2" />
            <rect x="13" y="13" width="7" height="7" rx="2" />
          </svg>
          {T.cards}
        </button>
        <button type="button" className={face === "table" ? "on" : ""} aria-pressed={face === "table"} onClick={() => setFace("table")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          {T.table}
        </button>
      </div>
    </div>
  );
}
export function Sigs<K extends string>({ list, on, set, total }: { list: { k: K; l: string; c: string; n: number | null }[]; on: K | null; set: (k: K | null) => void; total: number | null }) {
  if (!list.length) return null;
  return (
    <div className="cg3-sigs" role="group" aria-label={T.all}>
      <button type="button" className={on ? "" : "on"} aria-pressed={!on} onClick={() => set(null)}>
        {T.all}
        {total !== null && <em>{total.toLocaleString("en-US")}</em>}
      </button>
      {list.map((x) => (
        <button key={x.k} type="button" className={on === x.k ? "on" : ""} aria-pressed={on === x.k} style={{ background: x.c }} onClick={() => set(on === x.k ? null : x.k)} data-sig={x.k}>
          {x.l}
          {x.n !== null && <em>{x.n.toLocaleString("en-US")}</em>}
        </button>
      ))}
    </div>
  );
}
export function Find({ q, set, label }: { q: string; set: (q: string) => void; label: string }) {
  return (
    <label className="t2-find">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </svg>
      <input type="search" value={q} onChange={(e) => set(e.target.value)} aria-label={label} placeholder={label} />
    </label>
  );
}
export const Coin = () => (
  <svg className="t2-coin" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#f2b63a" />
    <circle cx="12" cy="12" r="8.5" fill="#f8d27c" />
    <path d="m12 6 4.5 11h-2.6L12 11.6 10.1 17H7.5z" fill="#7d4524" />
  </svg>
);
/** "+1 Add a person": what the tap earns, then what it does. */
export function AddBtn({ l, go }: { l: string; go: () => void }) {
  return (
    <button type="button" className="cg3-f t2-lime" aria-label={`${l}, plus 1 credit`} onClick={go}>
      <Coin />
      +1 {l}
    </button>
  );
}
export function Columns({ heads, on, set }: { heads: readonly Head[]; on: readonly string[]; set: (x: string[]) => void }) {
  return (
    <Pop end label={T.columns}>
      {() => (
        <div className="cg3-opts" role="group" aria-label={T.columns}>
          {heads.map((h) => (
            <Opt key={h.k} many l={h.l} on={on.includes(h.k)} go={() => set(on.includes(h.k) ? on.filter((x) => x !== h.k) : [...on, h.k])} />
          ))}
        </div>
      )}
    </Pop>
  );
}
export interface ToolLine {
  l: string;
  n?: number | null;
  go: () => void;
}
export function ToolsMenu({ ask, vocab, onAsk, lines }: { ask: string; vocab: Parameters<typeof AskBar>[0]["vocab"]; onAsk: Parameters<typeof AskBar>[0]["onGo"]; lines: ToolLine[] }) {
  return (
    <Pop end label={T.tools}>
      {(close) => (
        <div className="cg3-opts t2-tools" role="group" aria-label={T.tools}>
          <AskBar variant="line" rows={1} label={ask} placeholder={ask} vocab={vocab} onGo={(plan, text) => (close(), onAsk(plan, text))} />
          {lines.map((x) => (
            <button key={x.l} type="button" className="cg3-opt" onClick={() => (close(), x.go())}>
              {x.l}
              {x.n != null && <em>{x.n.toLocaleString("en-US")}</em>}
            </button>
          ))}
        </div>
      )}
    </Pop>
  );
}

/* ---------- a window in the middle of the screen ---------- */
export function Win({ label, onClose, children, w = 600, bare }: { label: string; onClose: () => void; children: ReactNode; w?: number; /** What is inside draws its own way out. */ bare?: boolean }) {
  const ref = useDialog(onClose);
  const root = typeof document === "undefined" ? null : (document.querySelector(".ui3") ?? document.body);
  if (!root) return null;
  return createPortal(
    <div className="t2-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="t2-win u3" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} style={{ "--t2-w": `${w}px` } as CSSProperties}>
        {!bare && (
          <button type="button" className="t2-x" aria-label="Close" onClick={onClose}>
            <span aria-hidden="true">{"\u00d7"}</span>
          </button>
        )}
        {children}
      </div>
    </div>,
    root,
  );
}

/* ---------- cells ---------- */
export const Lock = ({ s = 32 }: { s?: number }) => (
  <span className="t2-lock" style={{ width: s, height: s }} aria-hidden="true">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  </span>
);
export const Mu = ({ children, title }: { children: ReactNode; title?: string }) => (
  <span className="t2-mu" title={title}>
    {children}
  </span>
);
export const Dash = () => (
  <span className="t2-mu">
    <span aria-hidden="true">{"\u2013"}</span>
    <span className="sr-only">None yet</span>
  </span>
);
export const Tag = ({ c, children, title }: { c: string; children: ReactNode; title?: string }) => (
  <i style={{ background: c }} title={title}>
    {children}
  </i>
);
export const Two = ({ a, b }: { a: ReactNode; b?: ReactNode }) => (
  <span className="t2-two">
    <b>{a}</b>
    {b && <small>{b}</small>}
  </span>
);
/** A company: its logo and its name are one tap to its page. */
export function Co({ i, s = 32, sub }: { i: CoInfo; s?: number; sub?: ReactNode }) {
  const c = useApp();
  return (
    <a className="cg3-co" href={`?c=${encodeURIComponent(i.c.id)}`} title={coTitle(i)} onClick={(e) => (e.stopPropagation(), ownClick(e) && (e.preventDefault(), c.openCompany(i.c.id)))}>
      <CoLogo i={i} s={s} />
      {sub ? (
        <span className="t2-two">
          <b>{coTitle(i)}</b>
          <small>{sub}</small>
        </span>
      ) : (
        <b>{coTitle(i)}</b>
      )}
    </a>
  );
}

/* ---------- the one button of a row ---------- */
export function Btn({ l, aria, go, white, act }: { l: string; aria: string; go: (el: HTMLElement) => void; white?: boolean; act: string }) {
  return (
    <button type="button" className={`cg3-btn${white ? " t2-wh" : ""}`} aria-label={`${l}: ${aria}`} onClick={(e) => (e.stopPropagation(), go(e.currentTarget))} data-t2-act={act}>
      {l}
    </button>
  );
}
/** One unlock at a time from a button: it asks, spends and says so exactly as the same lock does anywhere else. */
export function UnlockBtn({ l, aria, t }: { l: string; aria: string; t: FactRef }) {
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="cg3-btn"
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={`${l}: ${aria}`}
      data-t2-act="unlock"
      onClick={(e) => {
        e.stopPropagation();
        setBusy(true);
        void Promise.resolve(ui.unlock(t)).finally(() => setBusy(false));
      }}
    >
      {l}
    </button>
  );
}
/** A locked company's button, by the same rules as on Companies: two choices on Free where it fits, and the day's limit in words. */
export function UnlockCo({ i, short }: { i: CoInfo; short?: boolean }) {
  const c = useApp();
  const ui = useUi();
  const l = short ? T.unlock : T.unlockCo;
  if (!i.c.empty) {
    if (lockedPairOn(c.me, !!ui.fitsLocked?.(i.c.id))) return <LockedPairCell id={i.c.id} className="cg3-btn" label={l} />;
    if (proOpensUsed(c.me))
      return (
        <button type="button" className="cg3-btn" disabled title={cappedCount(c.me.proOpens?.of)} aria-label={cappedCount(c.me.proOpens?.of)} data-capped>
          {CAPPED_SHORT}
        </button>
      );
  }
  return <UnlockBtn l={l} aria={coTitle(i)} t={{ entity: "company", id: i.c.id, field: "identity" }} />;
}

/* ---------- the table ---------- */
const Tick = ({ on, set, label }: { on: boolean; set: (on: boolean) => void; label: string }) => (
  <label className="t2-bx" onClick={(e) => e.stopPropagation()}>
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} aria-label={label} />
    <span aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="m4 12 6 6L20 6" />
      </svg>
    </span>
  </label>
);
const INSIDE = "a, button, input, select, label, [role=dialog]";
export function Table<R extends Row>({ name, lead, heads, rows, cell, next, sorter, picked, pick, pickAll, open, say, cls }: {
  name: string;
  /** The first column: what a row is. */
  lead: Head;
  heads: readonly Head[];
  rows: readonly R[];
  cell: (k: string, r: R) => ReactNode;
  next: (r: R) => ReactNode;
  sorter: Sorter<R>;
  picked: ReadonlySet<string>;
  pick: (key: string, on: boolean) => void;
  pickAll: (on: boolean) => void;
  open: (r: R, el: HTMLElement) => void;
  /** What a row is called, for its tick box. */
  say: (r: R) => string;
  cls: string;
}) {
  const all = rows.length > 0 && rows.every((r) => picked.has(r.key));
  const row = (r: R) => (e: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    if (!(e.target as HTMLElement).closest(INSIDE)) open(r, e.currentTarget);
  };
  return (
    <div className={`cg3-tw t2-tw ${cls}`}>
      <div className="cg3-scroll" tabIndex={0} role="region" aria-label={name}>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <Tick on={all} set={pickAll} label={all ? "Clear every row" : "Pick every row"} />
              </th>
              {[lead, ...heads].map((h) => (
                <SortHeader key={h.k} s={h.flat ? null : sorter} k={h.k}>
                  {h.l}
                </SortHeader>
              ))}
              <th scope="col">Next step</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              // The row is a larger target for the button already in it, so it is no control of its own.
              <tr key={r.key} data-row={r.key} className={picked.has(r.key) ? "sel" : undefined} onClick={row(r)}>
                <td>
                  <Tick on={picked.has(r.key)} set={(on) => pick(r.key, on)} label={`Pick ${say(r)}`} />
                </td>
                {[lead, ...heads].map((h) => (
                  <td key={h.k} data-col={h.k}>
                    {cell(h.k, r)}
                  </td>
                ))}
                <td>{next(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The dark bar while rows are picked. */
export function PickBar({ n, onPipeline, onNotes, onPass, onOpen, onClear }: { n: number; onPipeline: () => void; onNotes: () => void; onPass: () => void; /** What picked rows can still open, with its price asked first. Left out when nothing is locked. */ onOpen?: () => void; onClear: () => void }) {
  return (
    <div className="t2-pk" role="toolbar" aria-label="Actions for the rows you picked">
      <b role="status">{n.toLocaleString("en-US")} selected</b>
      <button type="button" className="w" onClick={onPipeline}>
        Add to pipeline
      </button>
      <button type="button" onClick={onNotes}>
        Draft notes
      </button>
      <button type="button" onClick={onPass}>
        Refer
      </button>
      {onOpen && (
        <button type="button" onClick={onOpen}>
          {T.unlock}
        </button>
      )}
      <button type="button" className="clr" onClick={onClear}>
        Clear
      </button>
    </div>
  );
}
/** One row's card: whose it is on top, one headline, one line, one button. */
export function Card({ c, k, head, h, p, children, open }: { c: string; k: string; head: ReactNode; h: ReactNode; p?: ReactNode; children: ReactNode; open: (el: HTMLElement) => void }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <article ref={ref} className="cg3-card t2-card" style={{ "--cg3-c": c } as CSSProperties} data-row={k} onClick={(e) => !(e.target as HTMLElement).closest(INSIDE) && ref.current && open(ref.current)}>
      <header>{head}</header>
      <h2>{h}</h2>
      {p && <p>{p}</p>}
      {children}
    </article>
  );
}
/** The rows picked: gone when the list on screen changes. */
export function usePicked(list: string) {
  const [picked, set] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => set(new Set()), [list]);
  return {
    picked,
    pick: (key: string, on: boolean) =>
      set((s) => {
        const n = new Set(s);
        if (on) n.add(key);
        else n.delete(key);
        return n;
      }),
    all: (keys: string[], on: boolean) => set(new Set(on ? keys : [])),
    clear: () => set(new Set()),
  };
}

/** Save view, with the member's saved ones first when there are any. */
export function SaveView<V extends { id: string; name: string }>({ mine, open, save }: { mine: V[]; open: (v: V) => void; save: () => void }) {
  if (!mine.length)
    return (
      <button type="button" className="cg3-f" onClick={save}>
        {T.save}
      </button>
    );
  return (
    <Pop end label={T.save}>
      {(close) => (
        <div className="cg3-opts">
          {mine.map((v) => (
            <button key={v.id} type="button" className="cg3-opt" onClick={() => (close(), open(v))}>
              {v.name}
            </button>
          ))}
          <button type="button" className="cg3-btn" onClick={() => (close(), save())}>
            {T.save}
          </button>
        </div>
      )}
    </Pop>
  );
}
