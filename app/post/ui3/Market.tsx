"use client";
/**
 * Your market (owner, Dec 21, 2026, mockups B1 and B2): Home's four numbers (lib/marketFunnel.ts, marketData.ts
 * useMarket), from the pipeline step on. Tapping a number opens the drill-down, where every other count lives: the
 * companies on Merlin, why each one made the list, the strongest first, and the people and warm ways in the member has.
 * Every number is a set of companies: its drill-down lists that set, and its "Show all" opens Companies on exactly it
 * (marketPick.ts), so the count there is the number here (owner retest, Dec 21, 2026).
 */
import { useEffect, useMemo, useState } from "react";
import { FUNNEL_KEYS, FUNNEL_WORDS, funnelHead, marketWords, type Funnel, type FunnelKey, type MarketPick, type WhyKey } from "@/lib/marketFunnel";
import { useApp } from "../shell/pages";
import { YOUR_CLIENT, clientOf } from "./dealState";
import { goTargets, useCoActs } from "./data";
import { CoLogo } from "./parts";
import { coFacts, coTitle } from "./model";
import { Ic } from "./icons";
import { useDialog } from "./work/parts";
import { usePipeline } from "../pipelineStore";
import { Bone } from "../bones";
import { setNavList } from "../navList";
import { marketList } from "./marketData";
import { askMarketPick } from "./marketPick";
import "./market.css";

const n = (v: number) => v.toLocaleString("en-US");
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The counts Home showed before the four numbers, kept in the drill-down: people you know, companies to talk to, warm ways in. */
export interface MarketMore {
  known: number | null;
  talk: number;
  warm: number | null;
}

/** Companies on exactly this set (marketPick.ts): the list a "Show all" opens. */
export function openMarket(c: ReturnType<typeof useApp>, p: MarketPick) {
  askMarketPick(p);
  goTargets(c);
}

/**
 * B1: the four numbers. `f`: null while the whole table or the day's Crystal Ball is on its way, drawn as a loading card,
 * never as zeros or "No companies match" (owner retest: a reload showed every number 0 for over 10 seconds). `lime`: its
 * button is the page's one lime (nothing on the path is next).
 */
export function MarketCard({ f, failed = false, lime, more, onMoves }: { f: Funnel | null; failed?: boolean; lime: boolean; more?: MarketMore; onMoves: () => void }) {
  const [open, setOpen] = useState<FunnelKey | null>(null);
  // A number that drops to 0 while its drill-down is open (a refresh): the drill-down closes, never shows an empty set.
  const openN = open && f ? f[open].length : null;
  useEffect(() => {
    if (openN === 0) setOpen(null);
  }, [openN]);
  if (!f)
    return (
      <section className="m-panel m-tabbed mkt" aria-labelledby="mkt-h" aria-busy={!failed || undefined} data-market data-market-loading={failed ? undefined : ""}>
        <p className="m-eyebrow tab">Your market</p>
        <h2 className="mkt-h" id="mkt-h">
          {failed ? "Your market didn't load. Reload the page to try again." : <span className="sr-only">Counting your market.</span>}
        </h2>
        {failed ? null : (
          <div className="mkt-fun" aria-hidden="true">
            {FUNNEL_KEYS.map((k) => (
              <span key={k} className="mkt-r mkt-wait">
                <span className="mkt-num">
                  <Bone w={56} h={24} />
                </span>
                <span className="mkt-lab">{FUNNEL_WORDS[k]}</span>
              </span>
            ))}
          </div>
        )}
      </section>
    );
  const counts = FUNNEL_KEYS.map((k) => f[k].length);
  const top = Math.max(1, counts[0]);
  // Nothing to show is no card (owner, Dec 21, 2026): every number 0 once loaded, and Your market is not on Home.
  if (counts.every((x) => x === 0)) return null;
  return (
    <section className="m-panel m-tabbed mkt" aria-labelledby="mkt-h" data-market>
      <p className="m-eyebrow tab">Your market</p>
      <h2 className="mkt-h" id="mkt-h">
        {funnelHead(f)}
      </h2>
      <div className="mkt-fun">
        {/* A number at 0 is not offered: no row, no drill-down onto an empty set. */}
        {FUNNEL_KEYS.map((k, i) => counts[i] === 0 ? null : (
          <button key={k} type="button" className={`mkt-r${k === "moves" ? " hot" : ""}`} onClick={() => setOpen(k)} data-funnel={k} data-count={counts[i]} aria-label={`${n(counts[i])} ${lower(FUNNEL_WORDS[k])}`}>
            <span className="mkt-bar" style={{ width: k === "moves" ? 0 : `${Math.max(8, Math.round((counts[i] / top) * 100))}%` }} />
            <span className="mkt-num">{n(counts[i])}</span>
            <span className="mkt-lab">{FUNNEL_WORDS[k]}</span>
            <Ic n="right" />
          </button>
        ))}
      </div>
      {f.moves.length ? (
        <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"} mkt-go`} onClick={onMoves}>
          See today&apos;s moves
        </button>
      ) : null}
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
  const [why, setWhy] = useState<"all" | WhyKey>("all");
  // A reason that drops to 0 while chosen goes back to All.
  useEffect(() => {
    if (why !== "all" && !f.why[why]) setWhy("all");
  }, [why, f.why]);
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const pick: MarketPick = { at, why: at === "likely" && why !== "all" ? why : null };
  // The set, strongest first (lib/marketFunnel.ts marketOrder): the order Companies lists it in and the company page steps through.
  const ids = useMemo(() => marketList(f, pick), [f, pick.at, pick.why]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => ids.map((id) => c.byId.get(id)).filter((i): i is NonNullable<typeof i> => !!i), [ids, c.byId]);
  const chips = at === "likely" ? ([["all", "All", f.likely.length], ["hiredFn", fn ? `Hired fractional ${fn} before` : "Hired a fractional before", f.why.hiredFn], ["hiredBefore", "Hired who comes before you", f.why.hiredBefore], ["signal", "A signal now", f.why.signal]] as const) : null;
  // A company opened from here steps through this list, in this order, so its "N of M" is its place here.
  const openCo = (id: string) => (setNavList(ids), onClose(), c.openCompany(id));
  return (
    <div className="m-scrim ui3 u3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet mkt-sheet" role="dialog" aria-modal="true" aria-labelledby="mkt-sheet-h" data-market-sheet={at} data-count={ids.length}>
        <div className="mkt-sheet-top">
          <p className="m-eyebrow">Your market</p>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <h2 className="mkt-sheet-h" id="mkt-sheet-h">
          {marketWords({ at }, f[at].length, fn)}
        </h2>
        <ul className="mkt-ladder">
          <li>
            <span className="d" />
            <span>Companies on Merlin</span>
            <b>{n(c.infos.length)}</b>
          </li>
          {FUNNEL_KEYS.filter((k) => f[k].length > 0).map((k) => (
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
              {chips.filter(([k, , count]) => k === "all" || count > 0).map(([k, label, count]) => (
                <button key={k} type="button" aria-pressed={why === k} className={`m-chip mkt-chip${why === k ? " on" : ""}`} onClick={() => setWhy(k)} data-why={k} data-count={count}>
                  {label} <small>{n(count)}</small>
                </button>
              ))}
            </div>
          </>
        ) : null}
        {list.length ? (
          <>
            <h3 className="mkt-sec">
              Strongest first <span>{n(Math.min(3, list.length))} of {n(list.length)}</span>
            </h3>
            <ul className="mkt-rows">
              {list.slice(0, 3).map((i) => (
                <li key={i.c.id}>
                  <button type="button" className="mkt-co" onClick={() => openCo(i.c.id)}>
                    <CoLogo i={i} s={40} />
                    <span>
                      <b>{i.c.hidden ? coTitle(i) : i.c.name}</b>
                      <small>{coFacts(i)}</small>
                    </span>
                  </button>
                  {saved.has(i.c.id) || clientOf(c.me, i.c.id) ? (
                    <span className="mkt-saved">
                      <Ic n="check" /> {clientOf(c.me, i.c.id) ? YOUR_CLIENT : "Saved"}
                    </span>
                  ) : (
                    <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={acts.busy === i.c.id} onClick={() => void acts.addPipe(i.c.id)}>
                      Save
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {list.length > 3 ? (
          <button type="button" className="m-btn m-btn-secondary mkt-go" data-market-all={ids.length} onClick={() => (onClose(), openMarket(c, pick))}>
            Show all {n(ids.length)}
          </button>
        ) : null}
        {more && (more.known !== 0 || more.warm !== 0 || more.talk > 0) ? (
          <>
            <h3 className="mkt-sec">Your ways in</h3>
            <ul className="mkt-ladder mkt-more">
              {more.known === 0 ? null : <li>
                <span className="d" />
                <button type="button" className="mkt-link" onClick={() => (onClose(), c.openPage("warm"))}>
                  Contacts and connections
                </button>
                <b>{more.known == null ? "·" : n(more.known)}</b>
              </li>}
              {more.warm === 0 ? null : <li>
                <span className="d" />
                <button type="button" className="mkt-link" onClick={() => (onClose(), c.openPage("warm"))}>
                  Ways in
                </button>
                <b>{more.warm == null ? "·" : n(more.warm)}</b>
              </li>}
              {more.talk === 0 ? null : <li>
                <span className="d" />
                <button type="button" className="mkt-link" onClick={() => (onClose(), goTargets(c))}>
                  Companies to talk to
                </button>
                <b>{n(more.talk)}</b>
              </li>}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}
