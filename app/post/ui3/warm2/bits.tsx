"use client";

/** The small parts Warm paths' views share: a company's logo, a person's picture, one card, the search box and the drawing of a way in. */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { coSay, factOf, plural, shortCo, wayStep, type W2Card, type W2Co, type W2Hit, type W2Way, type W2Who, type W2Zone } from "@/lib/paths/warm2Core";
import { usePlace } from "../../../ui/place";
import { CompanyLogo, companyInitials, coTint } from "../../../ui/shared";
import { useAppMaybe } from "../../shell/pages";
import { Ic } from "../icons";
import { Av, CoLogo } from "../parts";
import { searchW2 } from "./data";

export function Logo({ co, s = 44 }: { co: Pick<W2Co, "id" | "name" | "site">; s?: number }) {
  const i = useAppMaybe()?.byId.get(co.id);
  if (i) return <CoLogo i={i} s={s} name={co.name} />;
  const t = coTint(co.name ?? co.id);
  return (
    <span className={`m-logo${co.name ? "" : " locked"}`} data-initials={co.name ? companyInitials(co.name).slice(0, 1) : undefined} style={{ "--s": `${s}px`, "--fs": "14px", ...(co.name ? { "--mt-bg": t.background, "--mt-fg": t.color } : {}) } as CSSProperties} aria-hidden="true">
      <CompanyLogo name={co.name ?? "Locked company"} domain={co.site} hidden={!co.name} seed={co.id} />
    </span>
  );
}
export const Face = ({ w, s = 44 }: { w: Pick<W2Who, "name" | "member" | "id"> & { rel?: W2Who["rel"] }; s?: number }) => (
  <span className={`w2-face${w.rel === "new" ? " new" : ""}`}>
    <Av name={w.name} s={s} id={w.member} />
  </span>
);

export type Act = (way: W2Way, co: W2Co) => void;

/** One company: what is new there, the one person to start with, and one button. */
export function CoCard({ card, lead, google, onAct, onCo: seeWays }: { card: W2Card; lead: boolean; google: boolean; onAct: Act; onCo: (id: string) => void }) {
  const { co, way } = card;
  const step = way ? wayStep(way, google) : null;
  // Its name and its logo open the company, as on every page. "See options" opens its ways in.
  const c = useAppMaybe();
  const onCo = (id: string) => (c ? c.openCompany(id) : seeWays(id));
  const btn = `m-btn ${lead ? "m-btn-primary" : "m-btn-secondary"}`;
  return (
    <article className={`m-panel w2-card${lead ? " lead" : ""}`} data-w2-co={co.id} data-zone={co.zone ?? ""}>
      <button type="button" className="w2-card-h" onClick={() => onCo(co.id)} aria-label={`See ${coSay(co)}`}>
        <Logo co={co} />
      </button>
      <h2 className="m-h3">
        <button type="button" className="w2-card-t" onClick={() => onCo(co.id)}>
          {factOf(co)}
        </button>
      </h2>
      {way ? (
        <p className="w2-via">
          <Face w={way.who} s={36} />
          <span>
            <b>{`${way.who.first} ${way.there}`}</b>
            {way.who.proof ? <small>{way.who.proof}</small> : null}
          </span>
        </p>
      ) : null}
      {!way || !step ? (
        <button type="button" className={btn} onClick={() => seeWays(co.id)}>
          {co.name ? "See options" : "See the company"}
        </button>
      ) : step.still ? (
        <p className="w2-still">
          <span role="status">
            <Ic n="check" />
            {step.label}
          </span>
          <button type="button" className="m-btn m-btn-ghost" onClick={() => onCo(co.id)}>
            See company
          </button>
        </p>
      ) : (
        <button type="button" className={btn} data-w2-step={step.kind} onClick={() => onAct(way, co)}>
          {step.label}
        </button>
      )}
    </article>
  );
}

/** One search box for people and companies. A company takes a name or a website, in any form. */
export function Search({ onPerson, onCo, onNobody }: { onPerson: (id: string) => void; onCo: (id: string) => void; onNobody: (typed: string) => void }) {
  const [q, setQ] = usePlace<string>("warm.search", "");
  const [hit, setHit] = useState<W2Hit | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const seq = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const n = ++seq.current;
    const t = q.trim();
    setAt(-1);
    if (t.length < 2) return setHit(null), setErr(null);
    const wait = setTimeout(async () => {
      const r = await searchW2(t);
      if (n === seq.current) setHit(r.hit), setErr(r.error);
    }, 180);
    return () => clearTimeout(wait);
  }, [q]);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  const rows: { key: string; head: string | null; pic: ReactNode; title: string; line: string; go: () => void }[] = [
    ...(hit?.people ?? []).map((p, k) => ({ key: `p${p.id}`, head: k ? null : "People", pic: <Av name={p.name} s={36} id={p.member} />, title: p.name, line: [p.status, p.n ? plural(p.n, "company", "companies") : null].filter(Boolean).join(". "), go: () => onPerson(p.id) })),
    ...(hit?.companies ?? []).map((c, k) => ({ key: `c${c.co.id}`, head: k ? null : "Companies", pic: <Logo co={c.co} s={36} />, title: c.co.name ?? "Locked company", line: c.through ? `Through ${c.through}` : c.co.facts, go: () => onCo(c.co.id) })),
    ...(hit?.unknown ? [{ key: "none", head: null, pic: <Ic n="search" />, title: `Find a way into ${hit.unknown}`, line: "Merlin looks through everyone you know", go: () => onNobody(hit.unknown!) }] : []),
  ];
  const pick = (k: number) => rows[k] && (setOpen(false), rows[k].go());
  const show = open && q.trim().length >= 2;
  return (
    <div className="w2-search" ref={box} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <Ic n="search" />
      <input
        type="search"
        role="combobox"
        aria-label="Search a person or company"
        aria-expanded={show}
        aria-controls={`${id}-l`}
        aria-activedescendant={show && at >= 0 ? `${id}-${at}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        placeholder="Search a person or company"
        maxLength={120}
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            if (rows.length) setAt((x) => (x + (e.key === "ArrowDown" ? 1 : x < 0 ? 0 : -1) + rows.length) % rows.length);
          } else if (e.key === "Enter") (e.preventDefault(), pick(at < 0 ? 0 : at));
          else if (e.key === "Escape" && show) (e.stopPropagation(), setOpen(false));
        }}
      />
      {show && (
        <div className="w2-hits">
          <ul id={`${id}-l`} role="listbox" aria-label="People and companies">
            {rows.map((r, k) => (
              <li key={r.key} role="presentation">
                {r.head ? <span className="w2-hits-h" aria-hidden="true">{r.head}</span> : null}
                <button type="button" role="option" id={`${id}-${k}`} aria-selected={k === at} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(k)}>
                  {r.pic}
                  <span>
                    <b>{r.title}</b>
                    {r.line ? <small>{r.line}</small> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!hit ? <p role="status">{err ?? "Looking"}</p> : null}
        </div>
      )}
    </div>
  );
}

/* ---------- the drawing: You, a person, a company ---------- */

export interface FanNode {
  key: string;
  label: string;
  pic: ReactNode;
  /** own: someone of the member's they never met or wrote with, so never drawn as warm. */
  tone: "warm" | "own" | "new" | W2Zone;
  /** Who this person knows there, when they never worked there themself: drawn between them and the company. */
  next?: { label: string; pic: ReactNode };
}
/**
 * You on the left, up to 3 people, up to 3 companies; every person leads to every company, through who they know there when
 * they have no tie of their own. A solid line into a company means that person decides, works or worked there; You to someone
 * new is dashed. The list beside it says the same in words.
 */
export function Fan({ mid, end }: { mid: FanNode[]; end: FanNode[] }) {
  const m = mid.slice(0, 3).map((a, k) => ({ ...a, line: a.tone === "new" ? "new" : k || a.tone !== "warm" ? "" : "warm" }));
  // Of three, a straight line runs through the middle: a longer way there would sit under its neighbour's.
  if (m.length === 3 && m[1].next && !m[0].next) [m[0], m[1]] = [m[1], m[0]];
  else if (m.length === 3 && m[1].next && !m[2].next) [m[1], m[2]] = [m[2], m[1]];
  const long = m.some((a) => a.next);
  const [x0, x1, x2, x3] = long ? [12.5, 37.5, 62.5, 87.5] : [12, 50, 50, 86];
  const e = end.slice(0, 3);
  const rows = Math.max(m.length, e.length);
  // The box grows with its rows (warm2.css), so a name never sits under the next picture.
  const [top, last] = rows > 2 ? [12, 74] : [20, 66];
  const mid0 = (top + last) / 2;
  const y = (k: number, n: number) => (n === 1 ? mid0 : top + (k * (last - top)) / (n - 1));
  return (
    <div className={`m-panel w2-fan r${rows}${long ? " long" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {m.map((a, k) => (
          <g key={a.key} className={a.line}>
            <line className="first" x1={x0} y1={mid0} x2={x1} y2={y(k, m.length)} />
            {a.next ? <line x1={x1} y1={y(k, m.length)} x2={x2} y2={y(k, m.length)} /> : null}
            {e.map((b, j) => (
              <line key={b.key} x1={a.next ? x2 : x1} y1={y(k, m.length)} x2={x3} y2={y(j, e.length)} />
            ))}
          </g>
        ))}
      </svg>
      <span className="w2-node you" style={{ left: `${x0}%`, top: `${mid0}%` }}>
        <i>You</i>
      </span>
      {m.map((a, k) => (
        <span key={a.key} className={`w2-node ${a.tone}`} style={{ left: `${x1}%`, top: `${y(k, m.length)}%` }}>
          <i>{a.pic}</i>
          <em>{a.label}</em>
        </span>
      ))}
      {m.map((a, k) =>
        a.next ? (
          <span key={a.key} className="w2-node next" style={{ left: `${x2}%`, top: `${y(k, m.length)}%` }}>
            <i>{a.next.pic}</i>
            <em>{a.next.label}</em>
          </span>
        ) : null,
      )}
      {e.map((a, k) => (
        <span key={a.key} className={`w2-node co ${a.tone}`} style={{ left: `${x3}%`, top: `${y(k, e.length)}%` }}>
          <i>{a.pic}</i>
          <em>{shortCo(a.label)}</em>
        </span>
      ))}
    </div>
  );
}
