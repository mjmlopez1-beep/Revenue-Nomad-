"use client";

/**
 * The relationship map (owner, 2026-12-13: the inspiration mockup): Warm Paths' one company and the company page's How
 * you get in, drawn as a calm avatar graph, You, the person who can introduce you, and who decides.
 *
 *   Map / Compare   the graph, or the introductions as a list, each with its strength (relmapModel.ts strengthOf: from
 *                   real signals only) and one line on why.
 *   Top path only   the best path alone, or every path Merlin found (Show all). The best path wears "Best path"; the
 *                   selected path is a solid line, the others dashed, and the legend says so.
 *   The panel       the selected introduction: "You and Jordan" and "Jordan and Dana", each with what it rests on, its
 *                   source and how recent (dates only, from the member's own Calendar, Gmail, LinkedIn file or messages);
 *                   a gentle cooldown when the member asked them under a week ago; ONE button, the warm note drafter
 *                   (lib/warmNote.ts through PersonCard's DraftSheet) or the route's drafted ask; Only you can see this
 *                   map; Why now with See signal; Other people to reach, each Via someone.
 *
 * Everything comes from what the page already reads (GET /api/paths?way=, ?known=1, ?plans=1, ?warm=1): no new server
 * read, no new data. A locked person shows as what they are, never a name. Nothing is sent from here: every button
 * opens a draft the member sends themself.
 */
import { askedOf, pastTarget, useDeal } from "./dealState";
import { NextStepSheet, stepWords } from "./NextStep";
import { useRecord } from "./recordStore";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { RouteNode, RouteView, WarmRow, WayInView } from "@/lib/paths/types";
import type { CoInfo } from "../model";
import { useApp } from "../shell/pages";
import { useLayer } from "../ui";
import { useKnown } from "../network/usePaths";
import { usePlans } from "../network/useWays";
import { Ic } from "./icons";
import { Av } from "./parts";
import { relOfWarmth } from "./model";
import { DraftSheet, PersonBtn, PersonDraftSheet, personNote, useResolved } from "./PersonCard";
import {
  STRENGTH_HINT,
  capFirst,
  connectorOf,
  cooldownOf,
  evidenceLines,
  firstOf,
  isColdRoute,
  otherReach,
  primaryOf,
  reachPicks,
  reasonOf,
  requestRows,
  strengthOf,
  targetOf,
  wayCount,
  whyNowOf,
  type ReachItem,
} from "./relmapModel";
import "./relmap.css";

export interface RelMapProps {
  routes: RouteView[];
  /** The person the read names (a first name), when the routes lead to someone else there: the count says "to" them. */
  toward?: string | null;
  way: WayInView | null;
  /** The company's public id and its name as the member may see it. */
  companyId: string;
  company: string;
  i: CoInfo | null;
  sel: number;
  onSel: (n: number) => void;
  /** The route's own drafted ask (Warm Paths' AskSheet), for a route with nobody the member knows to write to. */
  onAsk: (r: RouteView) => void;
  /** The company page: smaller, no Why now (the page has the signals) and no Other people to reach. */
  compact?: boolean;
  /** Warm Paths' list, for Other people to reach. */
  rows?: readonly WarmRow[];
  /** Open another company's way in (Other people to reach), and its page (See signal). */
  onCompany?: (id: string) => void;
  onSignal?: () => void;
  /** A current signal the page knows (an open role), when the way in has none. */
  signal?: string | null;
}

export function RelMap({ routes, way, companyId, company, i, sel, onSel, onAsk, compact = false, rows = [], onCompany, onSignal, signal, toward = null }: RelMapProps) {
  const [mode, setMode] = useState<"map" | "compare">("map");
  const [topOnly, setTopOnly] = useState(false);
  const many = routes.length > 1;
  const s = Math.min(sel, Math.max(0, routes.length - 1));
  const shown = topOnly ? routes.slice(0, 1) : routes;
  const route = routes[topOnly ? 0 : s] ?? null;
  if (!route) return null;
  const count0 = wayCount(shown, company);
  // One person, one story: routes that reach someone else there are counted as the way to the read's person.
  const count = count0 && toward ? `${count0.replace(/ · to .*$/, "")} · to ${toward}` : count0;
  return (
    <section className={`m-panel rm${compact ? " rm-compact" : ""}`} data-relmap={mode} aria-label={`Your relationship map at ${company}`}>
      {many && (
        <div className="rm-seg" role="tablist" aria-label="How to see your paths">
          <button type="button" role="tab" aria-selected={mode === "map"} className={mode === "map" ? "on" : ""} onClick={() => setMode("map")}>
            <Ic size={20} n="network" />
            Map
          </button>
          <button type="button" role="tab" aria-selected={mode === "compare"} className={mode === "compare" ? "on" : ""} onClick={() => setMode("compare")}>
            <Ic size={20} n="layers" />
            Compare
          </button>
        </div>
      )}
      <div className="rm-field">
        {(count || many) && (
        <div className="rm-bar">
          {/* Only warm routes count: a note to someone never met is not "1 way in" (relmapModel.ts wayCount). */}
          {count && (
            <p className="rm-count" data-rm-count={count ? shown.filter((r) => !isColdRoute(r)).length : 0}>
              {count}
            </p>
          )}
          {many && (
            <button type="button" className="rm-filter" aria-pressed={topOnly} onClick={() => (setTopOnly((x) => !x), onSel(0))} data-rm-filter={topOnly ? "top" : "all"}>
              <Ic size={20} n="sliders" />
              {topOnly ? "Show all" : "Top path only"}
            </button>
          )}
        </div>
        )}
        {mode === "map" || !many ? (
          <>
            <PathGraph routes={shown} sel={topOnly ? 0 : s} onSel={onSel} compact={compact} />
            {/* The legend only beside other paths: one line alone needs no key. */}
            {shown.length > 1 && (
              <ul className="rm-legend" aria-label="What the lines mean">
                <li>
                  <i className="solid" />
                  Selected path
                </li>
                <li>
                  <i className="dash" />
                  Other paths
                </li>
              </ul>
            )}
          </>
        ) : (
          <CompareList routes={shown} sel={s} onSel={onSel} />
        )}
      </div>
      <ConnectorPanel route={route} way={way} companyId={companyId} i={i} onAsk={onAsk} compact={compact} signal={signal} onSignal={onSignal} />
      {!compact && <OtherReach routes={routes} sel={s} rows={rows} companyId={companyId} onSel={onSel} onCompany={onCompany} />}
    </section>
  );
}

/* ---------- the graph ---------- */

const nodeKey = (n: RouteNode) => `${n.role}:${n.label}`;

/**
 * You on the left, who decides on the right, the people in between on each path's own lane. Drawn in HTML (the avatars,
 * names and taps) over one SVG of lines, so it reads at 390px as well as on a desktop. The best path (the first) wears
 * "Best path"; the selected one is solid, the others dashed.
 */
export function PathGraph({ routes, sel, onSel, compact = false }: { routes: RouteView[]; sel: number; onSel: (n: number) => void; compact?: boolean }) {
  const c = useApp();
  const me = c.me;
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = () => setW(Math.max(280, Math.round(el.clientWidth) || 640));
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const phone = W < 520;
  const av = phone || compact ? 52 : 64;
  const lane = phone ? 140 : 156;
  const lanes = routes.length;
  // "Best path" sits over the first lane's middle person: room for it only when it shows.
  const top = lanes > 1 ? 46 : 8;
  // Each node's label is as wide as the space between columns allows (never wider than the card, never over its
  // neighbour), and the outer nodes sit half a label in from each edge, so no name runs off the card.
  const cols = Math.max(2, ...routes.map((r) => r.nodes.length));
  const nodeW = Math.max(72, Math.min(phone ? 112 : 140, Math.floor((W - 8 * cols) / cols)));
  const pad = Math.max(nodeW / 2 + 4, Math.min(phone ? 50 : 96, W / 6));
  const laneY = (k: number) => top + k * lane + av / 2 + 8;
  // Room under the last lane for its avatar, its name (two lines) and role: measured once drawn (below), estimated first.
  const est = laneY(lanes - 1) + av / 2 + 16 + (phone ? 62 : 70);
  const [H, setH] = useState(est);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    let low = 0;
    for (const n of el.querySelectorAll<HTMLElement>(".rm-node")) low = Math.max(low, n.offsetTop + n.offsetHeight);
    const want = Math.max(est, Math.ceil(low) + 6);
    if (Math.abs(want - H) > 1) setH(want);
  });
  const midY = lanes === 1 ? laneY(0) : (laneY(0) + laneY(lanes - 1)) / 2;
  // Each target once, at the middle of its lanes.
  const targets = new Map<string, number[]>();
  routes.forEach((r, k) => {
    const t = targetOf(r);
    if (t) targets.set(nodeKey(t), [...(targets.get(nodeKey(t)) ?? []), k]);
  });
  type P = { x: number; y: number; n: RouteNode; route: number; best: boolean };
  const pos = new Map<string, P>();
  pos.set("you", { x: pad, y: midY, n: routes[0].nodes[0], route: 0, best: false });
  for (const [k, ks] of targets) {
    const y = ks.reduce((a, b) => a + laneY(b), 0) / ks.length;
    const r = routes[ks.includes(sel) ? sel : ks[0]];
    pos.set(k, { x: W - pad, y, n: targetOf(r)!, route: ks.includes(sel) ? sel : ks[0], best: false });
  }
  routes.forEach((r, k) => {
    const mids = r.nodes.slice(1, -1);
    mids.forEach((n, j) => {
      const key = nodeKey(n);
      if (pos.has(key)) return;
      pos.set(key, { x: pad + ((j + 1) * (W - 2 * pad)) / (mids.length + 1), y: laneY(k), n, route: k, best: k === 0 });
    });
  });
  const ptOf = (r: RouteView, j: number) => (j === 0 ? pos.get("you")! : pos.get(nodeKey(r.nodes[j]))!);
  const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = (b.x - a.x) / 2;
    return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} C${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)} ${(b.x - dx).toFixed(1)} ${b.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  };
  // A direct path (nobody in between) bends through its own lane, so it never hides under another path's line.
  const directD = (r: RouteView, k: number) => {
    const a = pos.get("you")!;
    const b = ptOf(r, r.nodes.length - 1);
    const y = laneY(k);
    if (Math.abs(y - a.y) < 2 && Math.abs(y - b.y) < 2) return curve(a, b);
    const m = { x: W / 2, y };
    return `${curve(a, m)} ${curve(m, b).replace(/^M[^C]+/, "")}`;
  };
  const order = routes.map((_, k) => k).filter((k) => k !== sel).concat(routes[sel] ? [sel] : []);
  const best = routes[0];
  // "Best path" only beside other paths: one path alone is not a choice.
  const bestAt = best && lanes > 1 ? (best.nodes.length > 2 ? ptOf(best, 1) : { x: W / 2, y: laneY(0) }) : null;
  return (
    <div className="rm-graph" ref={box} style={{ height: H, "--av": `${av}px`, "--nw": `${nodeW}px` } as CSSProperties} data-rm-lanes={lanes}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {order.map((k) => {
          const r = routes[k];
          const on = k === sel;
          const d = r.between === 0 ? directD(r, k) : r.nodes.slice(1).map((_, j) => curve(ptOf(r, j), ptOf(r, j + 1))).join(" ");
          // A note to someone never met is drawn as no tie (dotted, quiet), never as a relationship.
          const cold = isColdRoute(r);
          return <path key={r.id} d={d} className={`rm-line${on && !cold ? " on" : ""}${cold ? " cold" : ""}${k === 0 ? " best" : ""}`} data-rm-line={cold ? "none" : on ? "solid" : "dashed"} />;
        })}
      </svg>
      {bestAt && (
        <span className="rm-best" style={{ left: bestAt.x, top: Math.max(0, bestAt.y - av / 2 - 34) }} data-rm-best>
          Best path
        </span>
      )}
      {[...pos.entries()].map(([k, p]) => {
        const you = k === "you";
        const n = p.n;
        const on = !you && (routes[sel]?.nodes.some((x) => nodeKey(x) === k) ?? false);
        const target = n.role === "target";
        const name = you ? "You" : n.label;
        const sub = you ? me.title || null : n.sub;
        const inner = (
          <>
            <span className={`rm-ring${on ? " on" : ""}${target ? " tgt" : ""}`}>{you ? <Av name={me.name} id={me.id} s={av} you pic={me.picture} /> : <Av name={n.label} s={av} hid={n.locked || n.company} />}</span>
            {/* The name (up to two lines) and role on a solid panel backing, so no path line runs through the words. A
                name still too long shows in full on hover (title) and in the detail panel below once tapped. */}
            <span className="rm-lbl" title={name}>
              <b className="rm-nm">{name}</b>
              {sub && <small className="rm-sub">{sub.replace(/ · decides$/, "")}</small>}
            </span>
          </>
        );
        return you ? (
          <div key={k} className="rm-node you" style={{ left: p.x, top: p.y - av / 2 }}>
            {inner}
          </div>
        ) : (
          <button
            key={k}
            type="button"
            className={`rm-node${on ? " on" : ""}`}
            style={{ left: p.x, top: p.y - av / 2 }}
            aria-pressed={on}
            aria-label={`${on ? "Selected: " : "Show the path through "}${name}${sub ? `, ${sub}` : ""}`}
            onClick={() => onSel(p.route)}
            data-rm-node={n.role}
          >
            {inner}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- compare ---------- */

export function CompareList({ routes, sel, onSel }: { routes: RouteView[]; sel: number; onSel: (n: number) => void }) {
  return (
    <div className="rm-compare">
      <h3 className="rm-h">Compare introductions</h3>
      <ul>
        {routes.map((r, k) => {
          const p = r.between > 0 ? connectorOf(r) : targetOf(r);
          const st = strengthOf(r);
          if (!p) return null;
          return (
            <li key={r.id}>
              <button type="button" className={`rm-row${k === sel ? " on" : ""}`} aria-pressed={k === sel} onClick={() => onSel(k)} data-rm-strength={st}>
                <Av name={p.label} s={52} hid={p.locked || p.company} />
                <span className="rm-row-t">
                  <b>{r.between > 0 ? p.label : `Write to ${firstOf(p)} directly`}</b>
                  {p.sub && <small>{p.sub.replace(/ · decides$/, "")}</small>}
                </span>
                <span className={`rm-chip ${st.toLowerCase()}`} title={STRENGTH_HINT[st]}>
                  {st}
                </span>
                <span className="rm-why">{reasonOf(r)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- the panel ---------- */

function ConnectorPanel({ route, way, companyId, i, onAsk, compact, signal, onSignal }: { route: RouteView; way: WayInView | null; companyId: string; i: CoInfo | null; onAsk: (r: RouteView) => void; compact: boolean; signal?: string | null; onSignal?: () => void }) {
  const c = useApp();
  const p1 = connectorOf(route);
  const tgt = targetOf(route);
  const direct = route.between === 0;
  const who = direct ? tgt : p1;
  // The member's own contact for the first person, by name (the same lookup as their person card): only then is there a date.
  const named = !!p1 && !p1.locked && !p1.company;
  const { k } = useResolved({ companyId: null, label: p1?.label ?? null, named });
  const knownRecent = useKnown().known?.recent ?? null;
  const plans = usePlans();
  const st = strengthOf(route);
  const lines = useMemo(() => evidenceLines(route, named ? k : null), [route, named, k]);
  const cool = cooldownOf(route, companyId, plans);
  const deal = useDeal(companyId);
  const live = (pastTarget(deal) && !["lost", "notnow"].includes(deal!.stage)) || !!askedOf(deal);
  const record = useRecord(live ? companyId : null);
  const [step, setStep] = useState(false);
  const act = primaryOf(route, cool);
  const why = compact ? null : whyNowOf(way, signal);
  const [draft, setDraft] = useState<null | "warm" | "direct">(null);
  // The warm note (lib/warmNote.ts via lib/moves.ts personNoteMove): to the person the member knows, about this company,
  // an ask for an intro or a check-in. With nobody of theirs to write to, the route's own drafted ask.
  const warm = useMemo(() => (k && i && !i.c.hidden ? personNote(c.me, i, null, k, null, { intro: act.kind === "intro", recent: knownRecent, signal: null }) : null), [k, i, c.me, act.kind, knownRecent]);
  const go = () => {
    // Something went out already, or this intro was asked for: the deal's next step, never the same ask again.
    if (live) return setStep(true);
    if ((act.kind === "intro" || act.kind === "checkin") && warm) return setDraft("warm");
    if (act.kind === "direct") return setDraft("direct");
    onAsk(route);
  };
  useEffect(() => setDraft(null), [route.id]);
  if (!who) return null;
  return (
    <div className="rm-panel" data-rm-panel={route.id}>
      <div className="rm-ph">
        <p className="rm-eyebrow">{direct ? (isColdRoute(route) ? `Write to ${firstOf(tgt)} directly` : `You know ${firstOf(tgt)}`) : `Via ${firstOf(p1)}`}</p>
        <span className={`rm-chip ${st.toLowerCase()}`} title={STRENGTH_HINT[st]} data-rm-strength={st}>
          {isColdRoute(route) ? "No tie yet" : `${st} tie`}
        </span>
      </div>
      <div className="rm-who">
        {named || (direct && tgt && !tgt.locked && !tgt.company) ? (
          <PersonBtn r={{ companyId: direct ? companyId : null, label: who.label, named: true, sub: who.sub, how: [route.chain] }} className="rm-who-b">
            <Av name={who.label} s={64} />
            <span>
              <b className="rm-who-n">{who.label}</b>
              {who.sub && <small>{who.sub.replace(/ · decides$/, "")}</small>}
            </span>
          </PersonBtn>
        ) : (
          <div className="rm-who-b">
            <Av name={who.label} s={64} hid />
            <span>
              <b className="rm-who-n">{capFirst(who.label)}</b>
              {who.sub && <small>{who.sub}</small>}
            </span>
          </div>
        )}
      </div>
      <ul className="rm-ev">
        {lines.map((l, n) => (
          <li key={n}>
            <Ic size={20} n={n === 0 ? "team" : "link"} />
            <div>
              <b>{l.title}</b>
              <p>{l.words}</p>
              {(l.source || l.when) && <small data-rm-source>{[l.source, l.when].filter(Boolean).join(" · ")}</small>}
            </div>
          </li>
        ))}
      </ul>
      {cool && (
        <div className="rm-cool" data-rm-cool={cool.days}>
          <b>{cool.title}</b>
          <p>{cool.line}</p>
        </div>
      )}
      <button type="button" className="m-btn m-btn-primary rm-go" onClick={go} data-rm-act={act.kind}>
        {(live && stepWords(record, deal)) || act.label}
        <Ic size={20} n="arrow" />
      </button>
      <p className="rm-private">
        <Ic size={20} n="lock" />
        Only you can see this map
      </p>
      {why && (
        <div className="rm-now" data-rm-now>
          <Ic size={20} n="bolt" />
          <p>
            <b>Why now</b> {why}
          </p>
          {onSignal && (
            <button type="button" className="m-btn m-btn-ghost rm-sig" onClick={onSignal}>
              See signal
              <Ic size={20} n="arrow" />
            </button>
          )}
        </div>
      )}
      {step && <NextStepSheet id={companyId} rec={record} onClose={() => setStep(false)} />}
      {draft === "warm" && warm && k && <DraftSheet draft={warm} to={{ name: k.name, role: k.title }} hideWarmth={!relOfWarmth(k.warmth)} intro={act.kind === "intro"} onClose={() => setDraft(null)} onAgent={() => (setDraft(null), c.openPage("agent"))} />}
      {draft === "direct" && tgt && <PersonDraftSheet r={{ companyId, label: tgt.label, named: true, sub: tgt.sub, how: [route.chain] }} onClose={() => setDraft(null)} onNone={() => (setDraft(null), onAsk(route))} />}
    </div>
  );
}

/* ---------- other people to reach ---------- */

function OtherReach({ routes, sel, rows, companyId, onSel, onCompany }: { routes: RouteView[]; sel: number; rows: readonly WarmRow[]; companyId: string; onSel: (n: number) => void; onCompany?: (id: string) => void }) {
  const items = useMemo(() => otherReach(routes, sel, rows, companyId), [routes, sel, rows, companyId]);
  if (!items.length) return null;
  const go = (x: ReachItem) => ("route" in x.to ? onSel(x.to.route) : onCompany?.(x.to.company));
  return (
    <div className="rm-other">
      <h3 className="rm-h2">Other people to reach</h3>
      <ul>
        {items.map((x) => (
          <li key={x.key}>
            <Av name={x.name} s={48} hid={x.hid} />
            <span className="rm-row-t">
              <b>{x.hid ? capFirst(x.name) : x.name}</b>
              {x.sub && <small>{x.sub}</small>}
            </span>
            <button type="button" className="rm-via" onClick={() => go(x)}>
              {x.via}
              <Ic size={20} n="arrow" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- who do you want to reach ---------- */

export function ReachSheet({ rows, onPick, onClose, onEvery }: { rows: readonly WarmRow[]; onPick: (id: string) => void; onClose: () => void; onEvery: () => void }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "trap", first: (root) => root.querySelector<HTMLElement>("input") });
  const picks = useMemo(() => reachPicks(rows, q), [rows, q]);
  return (
    <div className="m-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet rm-reach" role="dialog" aria-modal="true" aria-labelledby="rm-reach-h">
        <div className="rm-reach-h">
          <h2 className="m-h2" id="rm-reach-h">
            Who do you want to reach?
          </h2>
          <button type="button" className="m-iconbtn plain" aria-label="Close" onClick={onClose}>
            <Ic size={20} n="x" />
          </button>
        </div>
        <input className="rm-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="A person or a company" aria-label="A person or a company" autoComplete="off" />
        <ul className="rm-picks">
          {picks.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p.id)}>
                <Av name={p.name} s={52} hid={p.hid} />
                <span className="rm-row-t">
                  <b>{p.hid ? capFirst(p.name) : p.name}</b>
                  {p.sub && <small>{p.sub}</small>}
                </span>
                <Ic size={20} n="arrow" />
              </button>
            </li>
          ))}
        </ul>
        {!picks.length && (
          <div className="rm-none">
            <p>{q.trim() ? "Nobody by that name has a warm way in yet." : "No warm way in yet. Connect your network to see who can introduce you."}</p>
            <button type="button" className="m-btn m-btn-secondary" onClick={onEvery}>
              See every company that fits
              <Ic size={20} n="arrow" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- requests ---------- */

/** The member's asks (their plans), each with who it waits on and since when; a clear empty state with Explore a target. */
export function RequestsView({ onOpen, onExplore }: { onOpen: (company: string) => void; onExplore: () => void }) {
  const plans = usePlans();
  const rows = requestRows(plans);
  if (plans === null)
    return (
      <section className="m-panel rm-req" aria-busy="true">
        <p className="rm-req-wait">Loading your requests</p>
      </section>
    );
  if (!rows.length)
    return (
      <section className="m-panel rm-req rm-req-empty" data-rm-requests="0">
        <h2 className="m-h2">No requests yet</h2>
        <p className="m-sub">When you ask someone for an introduction, it shows here with who it waits on.</p>
        <button type="button" className="m-btn m-btn-primary rm-go" onClick={onExplore}>
          Explore a target
          <Ic size={20} n="arrow" />
        </button>
      </section>
    );
  return (
    <section className="m-panel rm-req" data-rm-requests={rows.length}>
      <ul>
        {rows.map((r) => (
          <li key={r.company} data-rm-due={r.due || undefined}>
            <span className="rm-row-t">
              <b>{r.name}</b>
              <small>{[r.via, r.since].join(" · ")}</small>
              <span className="rm-req-line">{r.line}</span>
            </span>
            <button type="button" className="m-btn m-btn-secondary" onClick={() => onOpen(r.company)}>
              Open
              <Ic size={20} n="arrow" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
