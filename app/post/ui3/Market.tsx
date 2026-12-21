"use client";
/**
 * Your market (owner, Dec 21, 2026, mockups B1 and B2): Home's one funnel of four numbers, each inside the one above
 * (lib/marketFunnel.ts), from the pipeline step on. Tapping a number opens the drill-down, where every other count lives:
 * the companies on Merlin, why each one made the list, the strongest first, and the people and warm ways in the member has.
 */
import { useMemo, useState } from "react";
import { FUNNEL_KEYS, FUNNEL_WORDS, funnelHead, type Funnel, type FunnelKey } from "@/lib/marketFunnel";
import { useApp } from "../shell/pages";
import { goTargets, useCoActs } from "./data";
import { CoLogo } from "./parts";
import { coFacts, coTitle } from "./model";
import { Ic } from "./icons";
import { useDialog } from "./work/parts";
import { usePipeline } from "../pipelineStore";
import "./market.css";

const n = (v: number) => v.toLocaleString("en-US");
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** B1: the four numbers. `lime`: its button is the page's one lime (nothing on the path is next). */
/** The counts Home showed before the four numbers, kept in the drill-down: people you know, companies to talk to, warm ways in. */
export interface MarketMore {
  known: number | null;
  talk: number;
  warm: number | null;
}

export function MarketCard({ f, lime, more, onMoves }: { f: Funnel; lime: boolean; more?: MarketMore; onMoves: () => void }) {
  const [open, setOpen] = useState<FunnelKey | null>(null);
  const counts = FUNNEL_KEYS.map((k) => f[k].length);
  const top = Math.max(1, counts[0]);
  return (
    <section className="m-panel m-tabbed mkt" aria-labelledby="mkt-h" data-market>
      <p className="m-eyebrow tab">Your market</p>
      <h2 className="mkt-h" id="mkt-h">
        {funnelHead(f)}
      </h2>
      <div className="mkt-fun">
        {FUNNEL_KEYS.map((k, i) => (
          <button key={k} type="button" className={`mkt-r${k === "moves" ? " hot" : ""}`} onClick={() => setOpen(k)} data-funnel={k} aria-label={`${n(counts[i])} ${lower(FUNNEL_WORDS[k])}`}>
            <span className="mkt-bar" style={{ width: k === "moves" ? 0 : `${Math.max(8, Math.round((counts[i] / top) * 100))}%` }} />
            <span className="mkt-num">{n(counts[i])}</span>
            <span className="mkt-lab">{FUNNEL_WORDS[k]}</span>
            <Ic n="right" />
          </button>
        ))}
      </div>
      <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"} mkt-go`} onClick={onMoves}>
        See today&apos;s moves
      </button>
      {open ? <MarketSheet f={f} at={open} more={more} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/** B2: the drill-down for one number. */
function MarketSheet({ f, at, more, onClose }: { f: Funnel; at: FunnelKey; more?: MarketMore; onClose: () => void }) {
  const c = useApp();
  const ref = useDialog(onClose);
  const acts = useCoActs();
  const pipe = usePipeline(false).view;
  const saved = useMemo(() => new Set((pipe?.entries ?? []).map((e) => e.company)), [pipe]);
  const [why, setWhy] = useState<"all" | "hiredFn" | "hiredBefore" | "signal">("all");
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const ids = f[at];
  const moves = new Set(f.moves);
  const active = new Set(f.active);
  const list = useMemo(() => {
    const keep = ids
      .map((id) => c.byId.get(id))
      .filter((i): i is NonNullable<typeof i> => !!i)
      .filter((i) => {
        if (why === "all") return true;
        const fns = i.c.engagements.filter((e) => !e.yours).map((e) => (e.cells.function?.s === "value" ? e.cells.function.v : null));
        if (why === "hiredFn") return !!fn && fns.includes(fn);
        if (why === "hiredBefore") return fns.some((x) => !!x && (c.me.before ?? []).includes(x));
        return active.has(i.c.id);
      });
    // Strongest first: today's moves, then a signal now, then the rest in the funnel's order.
    return keep.sort((a, b) => Number(moves.has(b.c.id)) - Number(moves.has(a.c.id)) || Number(active.has(b.c.id)) - Number(active.has(a.c.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, why, c.byId]);
  const chips = at === "likely" ? ([["all", "All", ids.length], ["hiredFn", fn ? `Hired fractional ${fn} before` : "Hired a fractional before", f.why.hiredFn], ["hiredBefore", "Hired who comes before you", f.why.hiredBefore], ["signal", "A signal now", f.why.signal]] as const) : null;
  return (
    <div className="m-scrim ui3 u3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet mkt-sheet" role="dialog" aria-modal="true" aria-labelledby="mkt-sheet-h" data-market-sheet={at}>
        <div className="mkt-sheet-top">
          <p className="m-eyebrow">Your market</p>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <h2 className="mkt-sheet-h" id="mkt-sheet-h">
          {n(ids.length)} {at === "moves" ? (ids.length === 1 ? "move today" : "moves today") : `${ids.length === 1 ? "company" : "companies"} ${at === "target" ? "that fit you" : at === "likely" ? "likely to need you" : "with an active signal"}`}
        </h2>
        <ul className="mkt-ladder">
          <li>
            <span className="d" />
            <span>Companies on Merlin</span>
            <b>{n(c.infos.length)}</b>
          </li>
          {FUNNEL_KEYS.map((k) => (
            <li key={k} className={k === at ? "on" : undefined}>
              <span className="d" />
              <span>{FUNNEL_WORDS[k]}</span>
              <b>{n(f[k].length)}</b>
            </li>
          ))}
        </ul>
        {chips ? (
          <>
            <h3 className="mkt-sec">Why they made the list</h3>
            <div className="m-chips" role="group" aria-label="Why they made the list">
              {chips.map(([k, label, count]) => (
                <button key={k} type="button" aria-pressed={why === k} className={`m-chip mkt-chip${why === k ? " on" : ""}`} onClick={() => setWhy(k)}>
                  {label} <small>{n(count)}</small>
                </button>
              ))}
            </div>
          </>
        ) : null}
        <h3 className="mkt-sec">
          Strongest first <span>{n(Math.min(3, list.length))} of {n(list.length)}</span>
        </h3>
        <ul className="mkt-rows">
          {list.slice(0, 3).map((i) => (
            <li key={i.c.id}>
              <button type="button" className="mkt-co" onClick={() => (onClose(), c.openCompany(i.c.id))}>
                <CoLogo i={i} s={40} />
                <span>
                  <b>{i.c.hidden ? coTitle(i) : i.c.name}</b>
                  <small>{coFacts(i)}</small>
                </span>
              </button>
              {saved.has(i.c.id) ? (
                <span className="mkt-saved">
                  <Ic n="check" /> Saved
                </span>
              ) : (
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={acts.busy === i.c.id} onClick={() => void acts.addPipe(i.c.id)}>
                  Save
                </button>
              )}
            </li>
          ))}
        </ul>
        {list.length > 3 ? (
          <button type="button" className="m-btn m-btn-secondary mkt-go" onClick={() => (onClose(), goTargets(c))}>
            Show all {n(list.length)}
          </button>
        ) : null}
        {more ? (
          <>
            <h3 className="mkt-sec">Your ways in</h3>
            <ul className="mkt-ladder mkt-more">
              <li>
                <span className="d" />
                <button type="button" className="mkt-link" onClick={() => (onClose(), c.openPage("warm"))}>
                  People you know
                </button>
                <b>{more.known == null ? "·" : n(more.known)}</b>
              </li>
              <li>
                <span className="d" />
                <button type="button" className="mkt-link" onClick={() => (onClose(), c.openPage("warm"))}>
                  Warm ways in
                </button>
                <b>{more.warm == null ? "·" : n(more.warm)}</b>
              </li>
              <li>
                <span className="d" />
                <button type="button" className="mkt-link" onClick={() => (onClose(), goTargets(c))}>
                  Companies to talk to
                </button>
                <b>{n(more.talk)}</b>
              </li>
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}
