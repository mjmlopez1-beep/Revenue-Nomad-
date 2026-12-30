"use client";

/**
 * Workflows, Advanced: the canvas on the v2 graph (lib/workflows/graph.ts). Readable nodes with
 * their group color, lines with their branch names, a step's settings only when it is selected (the
 * panel on the right). Drag a step to move it (or Alt and the arrow keys on a focused step), drag the
 * background to pan (or the arrow keys on the canvas), scroll or pinch to zoom (or + and -), and Fit
 * to screen (or 0). Positions are part of the graph: they save with Save changes. Select a step to rename it, switch it off, change its settings, choose what
 * happens when it fails, remove it, or add a step after it from the catalog. Edits stay on the page
 * until Save changes, which saves a draft (Unpublished changes); the engine checks it in plain words.
 * Phones get the step list, branches indented, a tap opens the step.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { casesOf, conditionProblem, creditsOf, outsOf, stepCredits, type GEdge, type GNode, type GraphVersion, type NodeType } from "@/lib/workflows/graph";
import type { StepPrices, WfScope } from "@/lib/workflows/types";
import { ConditionEditor, SwitchEditor } from "./Conditions";
import { Sheet, Switch } from "../parts";
import { WIc, type WIconName } from "../icons";
import type { CatItem } from "./WorkflowsPage";
import { ZOOM, clampK, fitView, startView, toWorld, zoomAt, type View } from "./canvasMath";

const W = 300;
const H = 72;
const G_ICON: Record<string, WIconName> = { trigger: "bolt", find: "search", ai: "spark", logic: "branch", act: "check", notify: "bell" };
const G_NAME: Record<string, string> = { trigger: "When this happens", find: "Find in Merlin", ai: "Merlin writes", logic: "Logic", act: "Do", notify: "Tell me" };
const OUT_WORDS: Record<string, string> = { fits: "Fits", no: "No", yes: "Yes", replied: "Replied", none: "No reply", sent: "Sent", skipped: "Skipped", expired: "Expired", unsure: "Unsure", other: "Other" };
const groupOf = (t: string) => (t.startsWith("trig.") ? "trigger" : t.split(".")[0]);
/** A path's name: Yes, Fits, a Switch's case value, Other. */
const outName = (n: GNode | undefined, out: string) => {
  const c = /^case:(\d+)$/.exec(out);
  if (c && n) return casesOf(n.settings)[Number(c[1]) - 1]?.value || `Path ${c[1]}`;
  return OUT_WORDS[out] ?? out.replace(/^(case|label):/, "");
};
/** What's on the screen now, saved or not: the editor's Test runs this. */
export interface OnScreen {
  nodes: GNode[];
  edges: GEdge[];
  dirty: boolean;
}

export function Canvas({ ver, catalog, prices, holds, busy, save, phone, side, onScreen }: { ver: GraphVersion; catalog: CatItem[]; prices?: StepPrices; holds: Record<string, string>; busy: boolean; save: (v: Pick<GraphVersion, "nodes" | "edges">) => void; phone: boolean; side: ReactNode; onScreen?: (v: OnScreen) => void }) {
  const [nodes, setNodes] = useState<GNode[]>(() => structuredClone(ver.nodes));
  const [edges, setEdges] = useState<GEdge[]>(() => structuredClone(ver.edges));
  const [sel, setSel] = useState<string | null>(null);
  const scope = (nodes.find((n) => groupOf(n.type) === "trigger")?.settings?.scope ?? null) as WfScope | null;
  const [cat, setCat] = useState(false);
  const [q, setQ] = useState("");
  const dirty = JSON.stringify(nodes) !== JSON.stringify(ver.nodes) || JSON.stringify(edges) !== JSON.stringify(ver.edges);
  const by = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const catBy = useMemo(() => new Map(catalog.map((x) => [x.type, x])), [catalog]);
  /** "Part of Pro" on a step the plan can't run, one added just now too. It never says a price. */
  const holdOn = (n: GNode) => holds[n.id] ?? catBy.get(n.type)?.hold ?? null;
  /** What the step costs this member now, as Simple says it: nothing on a plan where it is free. */
  const costOf = (n: GNode) => (prices ? stepCredits(n, { nodes, edges }, prices, scope, (t) => !!catBy.get(t)?.hold) : 0);
  const cur = sel ? by.get(sel) ?? null : null;
  // Where Add a step puts the new one: after the selected step, on the path picked (Add a step on this path).
  const [onPath, setOnPath] = useState<string | null>(null);
  useEffect(() => {
    onScreen?.({ nodes, edges, dirty });
  }, [nodes, edges, dirty, onScreen]);

  // Layout: the graph's own positions, in the world. The view (pan and zoom) places the world in the canvas.
  const P = (n: GNode) => n.pos;
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const [panning, setPanning] = useState(false);
  const [said, setSaid] = useState("");
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const fit = useCallback(() => {
    const el = box.current;
    if (el) setView(fitView(nodesRef.current.map((n) => ({ x: n.pos.x, y: n.pos.y, w: W, h: H + 16 })), el.clientWidth, el.clientHeight));
  }, []);
  // When the canvas opens: the whole workflow if it fits at a readable size, else its start. Fit to screen shows it all.
  useLayoutEffect(() => {
    const el = box.current;
    if (el) setView(startView(nodesRef.current.map((n) => ({ x: n.pos.x, y: n.pos.y, w: W, h: H + 16 })), el.clientWidth, el.clientHeight));
  }, [phone]);
  const zoomBy = (f: number) => {
    const el = box.current;
    if (el) setView((v) => zoomAt(v, v.k * f, el.clientWidth / 2, el.clientHeight / 2));
  };
  // Scroll or pinch (a trackpad pinch arrives as a wheel with Ctrl) zooms about the pointer; a sideways scroll or Shift pans.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return setView((v) => ({ ...v, x: v.x - (e.deltaX || e.deltaY), y: v.y }));
      setView((v) => zoomAt(v, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [phone]);
  // One pointer drags a step or pans the background; two pinch to zoom.
  const drag = useRef<null | { kind: "pan"; sx: number; sy: number; vx: number; vy: number } | { kind: "node"; id: string; sx: number; sy: number; px: number; py: number; moved: boolean }>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<null | { d: number; k: number }>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const t = e.target as HTMLElement;
    if (t.closest(".wf-ctl")) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: view.k };
      drag.current = null;
      return;
    }
    const id = t.closest<HTMLElement>("[data-node]")?.dataset.node;
    const n = id ? by.get(id) : null;
    if (n) drag.current = { kind: "node", id: n.id, sx: e.clientX, sy: e.clientY, px: n.pos.x, py: n.pos.y, moved: false };
    else {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      setPanning(true);
    }
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      const r = e.currentTarget.getBoundingClientRect();
      const k = pinch.current.k * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d);
      return setView((v) => zoomAt(v, k, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top));
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (d.kind === "pan") return setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    update(d.id, (n) => ({ ...n, pos: { x: d.px + toWorld(dx, view.k), y: d.py + toWorld(dy, view.k) } }));
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d?.kind === "node") {
      // A press without a move selects the step; a move leaves it where it was dropped.
      if (!d.moved) setSel(d.id);
      else setSaid(`${by.get(d.id)?.name ?? "The step"} moved. Save changes to keep it there.`);
    }
  };
  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const onKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest(".wf-ctl")) return;
    const a = ARROWS[e.key];
    const id = t.closest<HTMLElement>("[data-node]")?.dataset.node;
    if (a && id && e.altKey) {
      // Alt and an arrow moves the focused step (Shift: further).
      e.preventDefault();
      const by1 = e.shiftKey ? 100 : 20;
      update(id, (n) => ({ ...n, pos: { x: n.pos.x + a[0] * by1, y: n.pos.y + a[1] * by1 } }));
      return setSaid(`${by.get(id)?.name ?? "The step"} moved ${e.key.replace("Arrow", "").toLowerCase()}. Save changes to keep it there.`);
    }
    if (t !== e.currentTarget) return;
    if (a) {
      e.preventDefault();
      return setView((v) => ({ ...v, x: v.x - a[0] * 60, y: v.y - a[1] * 60 }));
    }
    if (e.key === "+" || e.key === "=") return e.preventDefault(), zoomBy(ZOOM.step);
    if (e.key === "-" || e.key === "_") return e.preventDefault(), zoomBy(1 / ZOOM.step);
    if (e.key === "0") return e.preventDefault(), fit();
  };

  const update = (id: string, f: (n: GNode) => GNode) => setNodes((ns) => ns.map((n) => (n.id === id ? f(n) : n)));
  const remove = (id: string) => {
    const ins = edges.filter((e) => e.to === id);
    const outs = edges.filter((e) => e.from === id);
    // Join what came in to what went out (the first line out), so the path stays whole.
    const joined = ins.flatMap((i) => outs.slice(0, 1).map((o) => ({ id: `e_${Math.random().toString(36).slice(2, 10)}`, from: i.from, out: i.out, to: o.to })));
    setEdges((es) => [...es.filter((e) => e.from !== id && e.to !== id), ...joined]);
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setSel(null);
  };
  const add = (type: NodeType) => {
    const after = cur ?? nodes[nodes.length - 1];
    const id = `n_${Math.random().toString(36).slice(2, 10)}`;
    const info = catBy.get(type)!;
    const outs = outsOf(after);
    const out = onPath && outs.includes(onPath) ? onPath : (outs[0] ?? "main");
    // A path that isn't the first sits beside the line, so each branch reads apart.
    const k = Math.max(0, outs.indexOf(out));
    const dx = outs.length > 1 ? (k - (outs.length - 1) / 2) * (W + 40) : 0;
    const n: GNode = { id, type, name: info.name, on: true, settings: {}, pos: { x: after.pos.x + dx, y: after.pos.y + 140 } };
    const next = edges.find((e) => e.from === after.id && e.out === out);
    // Below the step it follows: what came after it moves down, and the new step sits in the line.
    setNodes((ns) => [...ns.map((x) => (x.pos.y > after.pos.y && Math.abs(x.pos.x - n.pos.x) < W ? { ...x, pos: { ...x.pos, y: x.pos.y + 140 } } : x)), n]);
    setEdges((es) => [...es.filter((e) => e !== next), { id: `e_${id}`, from: after.id, out, to: id }, ...(next ? [{ id: `e_${id}_n`, from: id, out: (outsOf(n)[0] ?? "main"), to: next.to }] : [])]);
    setCat(false);
    setOnPath(null);
    setSel(id);
  };
  /** A Switch path removed: its line goes, and the paths after it move up one (case:3 becomes case:2). */
  const removeCase = (nodeId: string, i: number) => {
    const n = by.get(nodeId);
    if (!n) return;
    const cases = (Array.isArray(n.settings.cases) ? n.settings.cases : []).filter((_, j) => j !== i);
    update(nodeId, (x) => ({ ...x, settings: { ...x.settings, cases } }));
    setEdges((es) =>
      es
        .filter((e) => !(e.from === nodeId && e.out === `case:${i + 1}`))
        .map((e) => {
          const m = e.from === nodeId ? /^case:(\d+)$/.exec(e.out) : null;
          return m && Number(m[1]) > i + 1 ? { ...e, out: `case:${Number(m[1]) - 1}` } : e;
        }),
    );
  };

  const curve = (e: GEdge) => {
    const a = by.get(e.from);
    const b = by.get(e.to);
    if (!a || !b) return null;
    const outs = outsOf(a);
    const k = Math.max(0, outs.indexOf(e.out));
    const pa = P(a);
    const pb = P(b);
    const x1 = pa.x + (W * (k + 1)) / (outs.length + 1);
    const y1 = pa.y + H;
    const x2 = pb.x + W / 2;
    const y2 = pb.y;
    const dy = Math.max(40, (y2 - y1) / 2);
    return { d: `M${x1} ${y1} C${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2, off: !a.on || !b.on };
  };

  const list = (
    <div className="wf3-list">
      {nodes
        .slice()
        .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x)
        .map((n) => {
          const into = edges.find((e) => e.to === n.id);
          return (
            <button key={n.id} type="button" className={`wf-li${n.on ? "" : " off"}`} style={{ marginLeft: n.pos.x > 0 ? 28 : n.pos.x < 0 ? 14 : 0 }} onClick={() => setSel(n.id)}>
              <span className={`wf-gi g-${groupOf(n.type)}`} aria-hidden="true">
                <WIc n={G_ICON[groupOf(n.type)] ?? "spark"} />
              </span>
              <span>
                <b>{n.name}</b>
                <small>
                  {into && into.out !== "main" ? `${outName(by.get(into.from), into.out)} · ` : ""}
                  {conditionProblem(n) ? "Needs a condition · " : ""}
                  {G_NAME[groupOf(n.type)]}
                  {holdOn(n) ? ` · ${holdOn(n)}` : ""}
                  {n.on ? "" : " · Off"}
                </small>
              </span>
              <WIc n="chev" />
            </button>
          );
        })}
    </div>
  );

  const panel = cur && (
    <div className="wf3-panel">
      <div className="wf-ph">
        <span className={`wf-gi g-${groupOf(cur.type)}`} aria-hidden="true">
          <WIc n={G_ICON[groupOf(cur.type)] ?? "spark"} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <input aria-label="Step name" value={cur.name} maxLength={60} onChange={(e) => update(cur.id, (n) => ({ ...n, name: e.target.value }))} />
          <p className="m-small">{catBy.get(cur.type)?.sub}</p>
        </div>
        <button type="button" className="m-iconbtn sm plain" aria-label="Close the step" onClick={() => setSel(null)}>
          <WIc n="x" />
        </button>
      </div>
      <div className="wf-pb">
        {groupOf(cur.type) !== "trigger" && (
          <div className="w-row">
            <span style={{ flex: 1 }}>{catBy.get(cur.type)?.sends || cur.type === "logic.ask" ? "On (off stops this path: your tap can't be skipped)" : "On (off: skipped, and what came in carries on)"}</span>
            <Switch sm on={cur.on} label="Step on" set={(v) => update(cur.id, (n) => ({ ...n, on: v }))} />
          </div>
        )}
        {conditionProblem(cur) && (
          <p className="wf3-warn" role="alert">
            <WIc n="x" /> <span>{conditionProblem(cur)} It can&apos;t be saved or go live until then.</span>
          </p>
        )}
        {cur.type === "logic.if" || cur.type === "logic.filter" ? (
          <ConditionEditor n={cur} set={(s) => update(cur.id, (n) => ({ ...n, settings: s }))} />
        ) : cur.type === "logic.switch" ? (
          <SwitchEditor n={cur} set={(s) => update(cur.id, (n) => ({ ...n, settings: s }))} onRemoveCase={(i) => removeCase(cur.id, i)} />
        ) : (
          <Settings n={cur} set={(s) => update(cur.id, (n) => ({ ...n, settings: s }))} />
        )}
        {outsOf(cur).length > 1 && (
          <div className="wf3-paths" aria-label="Paths">
            <b className="wf3-cond-h">Paths</b>
            {outsOf(cur).map((out) => {
              const e = edges.find((x) => x.from === cur.id && x.out === out);
              const to = e ? by.get(e.to) : null;
              return (
                <div key={out} className="wf3-path">
                  <span className={`wf-elabel ${["fits", "yes", "replied", "sent"].includes(out) ? "yes" : "no"}`}>{outName(cur, out)}</span>
                  <span className="wf3-path-to">{to ? <>Then: <b>{to.name}</b></> : "Nothing yet: the run ends here."}</span>
                  <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => (setOnPath(out), setCat(true))}>
                    <WIc n="plus" /> Add a step on this path
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {groupOf(cur.type) !== "trigger" && (
          <label className="w-field">
            <span>If this step fails</span>
            <select className="w-sel" value={cur.onError ?? "stop"} onChange={(e) => update(cur.id, (n) => ({ ...n, onError: e.target.value as "stop" | "skip" }))}>
              <option value="stop">Stop the run and tell me</option>
              <option value="skip">Skip it and carry on</option>
            </select>
          </label>
        )}
        {costOf(cur) > 0 && <p className="wf-pill cr">Costs up to {creditsOf(costOf(cur))}, quoted before it spends</p>}
        {holdOn(cur) && <p className="wf-pill plan">{holdOn(cur)}</p>}
      </div>
      <div className="wf-pf">
        <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => (setOnPath(null), setCat(true))}>
          <WIc n="plus" /> Add a step after
        </button>
        {groupOf(cur.type) !== "trigger" && (
          <button type="button" className="m-btn m-btn-sm m-btn-ghost w-btn-danger" onClick={() => remove(cur.id)}>
            <WIc n="trash" /> Remove
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="wf3-adv">
      <div className="wf3-advbar">
        <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => (setOnPath(null), setCat(true))}>
          <WIc n="plus" /> Add a step
        </button>
        <span className="m-small">{dirty ? "Changes on this page, not saved yet." : phone ? "Select a step for its settings." : "Select a step for its settings. Drag a step to move it, drag the background to pan, scroll to zoom."}</span>
        <span className="w-sp" />
        {dirty && (
          <>
            <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => (setNodes(structuredClone(ver.nodes)), setEdges(structuredClone(ver.edges)), setSel(null))}>
              <WIc n="undo" /> Undo changes
            </button>
            <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy} onClick={() => save({ nodes, edges })}>
              Save changes
            </button>
          </>
        )}
      </div>
      <div className="wf3-advbody">
        {phone ? (
          list
        ) : (
          <div
            ref={box}
            className={`wf-canvas wf3-canvas${panning ? " panning" : ""}`}
            tabIndex={0}
            role="group"
            aria-label="Workflow canvas. Arrow keys pan, plus and minus zoom, 0 fits it to the screen. On a step, Enter opens its settings and Alt with an arrow key moves it."
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey}
          >
            <div className="wf3-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
              <svg className="wf-edges" width={1} height={1} aria-hidden="true">
                {edges.map((e) => {
                  const k = curve(e);
                  return k ? <path key={e.id} d={k.d} className={k.off ? "off" : "live"} /> : null;
                })}
              </svg>
              {edges.map((e) => {
                const k = curve(e);
                return k && e.out !== "main" ? (
                  <span key={`l${e.id}`} className={`wf-elabel ${["fits", "yes", "replied", "sent"].includes(e.out) ? "yes" : "no"}`} style={{ left: k.mx, top: k.my }}>
                    {outName(by.get(e.from), e.out)}
                  </span>
                ) : null;
              })}
              {nodes.map((n) => {
                const p = P(n);
                const ci = catBy.get(n.type);
                return (
                  <button key={n.id} type="button" data-node={n.id} aria-pressed={sel === n.id} className={`wf-node wf3-node${sel === n.id ? " sel" : ""}${n.on ? "" : " off"}${groupOf(n.type) === "trigger" ? " trig" : ""}`} style={{ left: p.x, top: p.y, width: W }} onClick={(e) => e.detail === 0 && setSel(n.id)}>
                    <span className="wf-badges">
                      {costOf(n) > 0 && <span className="wf-pill cr">{creditsOf(costOf(n))}</span>}
                      {holdOn(n) && <span className="wf-pill plan">{holdOn(n)}</span>}
                      {conditionProblem(n) && <span className="wf-pill warn">Needs a condition</span>}
                      {ci?.sends && <span className="wf-pill lock">Your tap</span>}
                    </span>
                    <span className="wf-nh">
                      <span className={`wf-gi g-${groupOf(n.type)}`} aria-hidden="true">
                        <WIc n={G_ICON[groupOf(n.type)] ?? "spark"} />
                      </span>
                      <span style={{ minWidth: 0, textAlign: "left" }}>
                        <span className="wf-src">{G_NAME[groupOf(n.type)]}</span>
                        <span className="wf-nname" style={{ display: "block" }}>
                          {n.name}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="wf-ctl wf3-zoom" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" title="Zoom out" disabled={view.k <= ZOOM.min + 0.001} onClick={() => zoomBy(1 / ZOOM.step)}>
                <WIc n="zout" />
              </button>
              <button type="button" className="wf3-zpct" aria-label={`Actual size. The zoom is ${Math.round(clampK(view.k) * 100)}%`} title="Actual size" onClick={() => box.current && setView((v) => zoomAt(v, 1, box.current!.clientWidth / 2, box.current!.clientHeight / 2))}>
                {Math.round(clampK(view.k) * 100)}%
              </button>
              <button type="button" aria-label="Zoom in" title="Zoom in" disabled={view.k >= ZOOM.max - 0.001} onClick={() => zoomBy(ZOOM.step)}>
                <WIc n="zin" />
              </button>
              <button type="button" aria-label="Fit to screen" title="Fit to screen" onClick={fit}>
                <WIc n="fit" />
              </button>
            </div>
            <span className="w-sr" role="status" aria-live="polite">
              {said}
            </span>
          </div>
        )}
        {!phone && <aside className="wf3-advside">{panel ?? side}</aside>}
      </div>
      {phone && cur && (
        <Sheet title={cur.name} onClose={() => setSel(null)}>
          {panel}
        </Sheet>
      )}
      {cat && (
        <Sheet title={onPath && cur ? `Add a step on the ${outName(cur, onPath)} path` : "Add a step"} onClose={() => (setCat(false), setOnPath(null))} lg>
          <label className="w-search">
            <WIc n="search" />
            <input value={q} placeholder="Search steps" aria-label="Search steps" onChange={(e) => setQ(e.target.value)} />
          </label>
          {["find", "ai", "logic", "act", "notify"].map((g) => {
            const xs = catalog.filter((x) => x.group === g && (!q || `${x.name} ${x.sub}`.toLowerCase().includes(q.toLowerCase())));
            return xs.length ? (
              <div key={g}>
                <div className="wf-cat-g">{G_NAME[g]}</div>
                {xs.map((x) => (
                  <button key={x.type} type="button" className={`wf-cat-i${x.stub ? " stub" : ""}`} disabled={!!x.stub} onClick={() => add(x.type)}>
                    <span className={`wf-gi g-${g}`} aria-hidden="true">
                      <WIc n={G_ICON[g]} />
                    </span>
                    <span>
                      <b>{x.name}</b>
                      <small>{x.sub}</small>
                    </span>
                    {x.hold ? <span className="wf-pill plan">{x.hold}</span> : prices && stepCredits({ id: "", type: x.type as NodeType, settings: {} }, null, prices, scope) > 0 ? <span className="wf-pill cr">Up to {creditsOf(stepCredits({ id: "", type: x.type as NodeType, settings: {} }, null, prices, scope))}</span> : null}
                  </button>
                ))}
              </div>
            ) : null;
          })}
        </Sheet>
      )}
    </div>
  );
}

/** A step's settings, by type: the fields the engine reads (graph.ts cleanSettings). */
function Settings({ n, set }: { n: GNode; set: (s: Record<string, unknown>) => void }) {
  const s = n.settings;
  const num = (k: string, label: string, min: number, max: number, d = min) => (
    <label className="w-field" key={k}>
      <span>{label}</span>
      <input className="w-in" type="number" min={min} max={max} value={Number(s[k] ?? d)} onChange={(e) => set({ ...s, [k]: Number(e.target.value) })} />
    </label>
  );
  const text = (k: string, label: string, area = false) => (
    <label className="w-field" key={k}>
      <span>{label}</span>
      {area ? <textarea className="w-ta" value={String(s[k] ?? "")} onChange={(e) => set({ ...s, [k]: e.target.value })} /> : <input className="w-in" value={String(s[k] ?? "")} onChange={(e) => set({ ...s, [k]: e.target.value })} />}
    </label>
  );
  switch (n.type) {
    case "act.send":
      return (
        <>
          {num("days", "Skipped if not answered in (days)", 1, 14)}
          <label className="w-row">
            <span style={{ flex: 1 }}>Ask me by email too</span>
            <Switch sm on={s.email === true} label="Ask me by email too" set={(v) => set({ ...s, email: v })} />
          </label>
          {text("subject", "Subject (empty: the draft's)")}
          {text("body", "Note (empty: the draft's)", true)}
        </>
      );
    // Deal desk (lib/workflows/desk.ts): each proposal trigger's threshold.
    case "trig.unopened":
      return num("n", "Days after you share it, never opened", 1, 30, 3);
    case "trig.reopened":
      return num("n", "Times opened, not accepted", 2, 20, 3);
    case "trig.pricing":
      return num("n", "Times back on the pricing, not accepted", 1, 20, 2);
    case "trig.stalled":
      return num("n", "Hours after the accept form opens, not finished", 1, 168, 24);
    case "logic.wait":
      return (
        <>
          {num("days", "Days", 0, 30)}
          {num("hours", "Hours", 0, 23)}
        </>
      );
    case "logic.waitreply":
      return num("days", "Days to wait for a reply", 1, 30);
    case "logic.ask":
      return (
        <>
          {text("question", "The question")}
          {num("days", "Taken as No after (days)", 1, 14)}
        </>
      );
    case "act.remind":
      return num("days", "Remind me in (days)", 1, 30);
    case "act.move":
      return (
        <label className="w-field">
          <span>Move the deal to</span>
          <select className="w-sel" value={String(s.stage ?? "replied")} onChange={(e) => set({ ...s, stage: e.target.value })}>
            {["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow"].map((x) => (
              <option key={x} value={x}>
                {x === "reach" ? "Target" : x === "notnow" ? "Not now" : x[0].toUpperCase() + x.slice(1)}
              </option>
            ))}
          </select>
        </label>
      );
    case "ai.write":
    case "ai.agent":
      return text("prompt", "What Merlin writes", true);
    case "ai.decide":
      return text("question", "The question", true);
    case "notify.me":
    case "notify.bell":
    case "notify.email":
    case "notify.slack":
    case "notify.webhook":
      return text("text", "The line (empty: the run's own)");
    default:
      return <p className="w-help">Nothing to set for this step.</p>;
  }
}
