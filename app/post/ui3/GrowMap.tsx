"use client";

/**
 * Your map (lib/grow.ts growMap), first on My Network: you in the middle, the fractionals you know on
 * the inner ring (in both your contacts, joined from your invite, or referral partners), and on the
 * outer ring the companies their seats open for you. A company with 2 or more ways in is gold; anything
 * new in the last 7 days has a ring. The counts are real and go down when a fractional leaves.
 *
 * Every node taps through: a fractional opens their card (Say hi, which sends nothing until the member
 * taps Send, and the companies their seats open); a company opens its record. On Free a company still
 * locked is described (industry, size), never named. The same nodes are listed below the drawing as
 * 44px rows, for phones and screen readers.
 */
import { useEffect, useMemo, useState } from "react";
import type { MapView } from "@/lib/grow";
import { COLD_STOP, type MapCo, type MapFr } from "@/lib/growCore";
import { loadGrowMap, openInviteKnown } from "../growStore";
import { takeOpenedGrow, useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { Ic } from "./icons";
import { Av } from "./parts";
import { useDialog } from "./work/parts";
import "./grow.css";

const R1 = 118;
const R2 = 228;
/** Companies drawn on the ring; the rest are in the list under it. */
const RING_MAX = 36;
const FR_MAX = 14;

const pt = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
const coLabel = (c: MapCo) => c.name ?? c.about;

/** Where each node sits: companies evenly round the outer ring, each fractional at the middle of the companies it opens. */
function layout(m: MapView) {
  // Round the ring in the order of the fractionals who open them, so each one's lines stay short.
  const frOrder = new Map(m.frs.map((f, i) => [f.id, i]));
  const firstVia = (c: MapCo) => Math.min(...c.via.map((v) => frOrder.get(v) ?? 99));
  const cos = m.cos.slice(0, RING_MAX).sort((a, b) => firstVia(a) - firstVia(b) || b.ways - a.ways);
  const n = Math.max(cos.length, 12);
  const ang = new Map(cos.map((c, i) => [c.id, ((-90 + (i * 360) / n) * Math.PI) / 180]));
  const frs = m.frs.slice(0, FR_MAX);
  const taken: number[] = [];
  const frPos = new Map<string, [number, number]>();
  frs.forEach((f, i) => {
    let sx = 0;
    let sy = 0;
    for (const id of f.cos) {
      const a = ang.get(id);
      if (a === undefined) continue;
      sx += Math.cos(a);
      sy += Math.sin(a);
    }
    let a = sx || sy ? Math.atan2(sy, sx) : ((-90 + (i * 360) / Math.max(frs.length, 1)) * Math.PI) / 180;
    // Never on top of another: nudged round until there is room for a 44px tap.
    for (let k = 0; k < 24 && taken.some((t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < 0.42); k++) a += 0.21;
    taken.push(a);
    frPos.set(f.id, pt(a, R1));
  });
  return { cos, frs, ang, frPos };
}

export function GrowMap({ preload }: { preload?: MapView }) {
  const c = useApp();
  const [m, setM] = useState<MapView | null>(preload ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [fr, setFr] = useState<{ f: MapFr; hi: boolean } | null>(null);
  useEffect(() => {
    if (preload) return;
    let live = true;
    void loadGrowMap().then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setM(r);
      // From a "you already know each other" email: their card opens (Say hi, or their seats).
      const hi = takeOpenedGrow("hi");
      const seats = takeOpenedGrow("seats");
      const f = r.frs.find((x) => x.id === (hi || seats));
      if (f) setFr({ f, hi: !!hi });
    });
    return () => {
      live = false;
    };
  }, [preload]);
  const L = useMemo(() => (m ? layout(m) : null), [m]);
  if (err) return null;
  if (!m || !L)
    return (
      <section className="m-panel gm" aria-busy="true" data-grow-map>
        <p className="gw-note">Drawing your map…</p>
      </section>
    );
  const k = m.counts;
  const openCo = (co: MapCo) => c.openCompany(co.id);
  const byId = new Map(m.cos.map((x) => [x.id, x]));
  const empty = !m.frs.length;
  return (
    <section className="m-panel gm" aria-labelledby="gm-h" data-grow-map>
      <div className="gm-top">
        <div>
          <h2 className="m-h2" id="gm-h">
            Your map
          </h2>
          <p className="m-sub">{COLD_STOP} Go in warm through fractionals you know.</p>
        </div>
        <button type="button" className="m-btn m-btn-primary gm-invite" onClick={openInviteKnown} data-invite-more>
          <Ic n="plus" />
          Invite more fractionals
        </button>
      </div>

      <div className="gm-stats" role="list" data-map-counts>
        <div role="listitem">
          <b data-n="fractionals">{k.fractionals.toLocaleString("en-US")}</b>
          <span>{k.fractionals === 1 ? "fractional you know" : "fractionals you know"}</span>
        </div>
        <div role="listitem">
          <b data-n="paths">{k.paths.toLocaleString("en-US")}</b>
          <span>{k.paths === 1 ? "warm path" : "warm paths"}</span>
        </div>
        <div role="listitem">
          <b data-n="two">{k.twoWays.toLocaleString("en-US")}</b>
          <span>with 2 ways in</span>
        </div>
        {k.newWeek > 0 && (
          <div className="gm-up" role="listitem">
            <b data-n="week">+{k.newWeek.toLocaleString("en-US")}</b>
            <span>this week</span>
          </div>
        )}
      </div>

      <div className="gm-draw">
        <svg viewBox="-270 -270 540 540" className="gm-svg" role="group" aria-label={`Your map: you in the middle, ${k.fractionals} fractionals you know around you, ${k.paths} companies they open for you on the outside`}>
          <circle className="gm-orbit" r={R1} />
          <circle className="gm-orbit" r={R2} />
          <g>
            {L.frs.map((f) => {
              const p = L.frPos.get(f.id)!;
              return (
                <g key={f.id}>
                  <line className="gm-e1" x1={0} y1={0} x2={p[0]} y2={p[1]} />
                  {f.cos.map((id) => {
                    const a = L.ang.get(id);
                    if (a === undefined) return null;
                    const q = pt(a, R2);
                    return <line key={id} className={`gm-e2${(byId.get(id)?.ways ?? 0) > 1 ? " hot" : ""}`} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />;
                  })}
                </g>
              );
            })}
          </g>
          <g>
            {L.cos.map((co) => {
              const [x, y] = pt(L.ang.get(co.id)!, R2);
              return (
                <g key={co.id} className="gm-node" role="button" tabIndex={0} aria-label={`${coLabel(co)}. ${co.ways > 1 ? `${co.ways} ways in` : "1 way in"}${co.isNew ? ". New this week" : ""}`} onClick={() => openCo(co)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openCo(co))} data-co={co.locked ? "locked" : "named"}>
                  <title>{coLabel(co)}</title>
                  <circle className="gm-hit" cx={x} cy={y} r={30} />
                  {co.isNew && <circle className="gm-ring" cx={x} cy={y} r={15} />}
                  <circle className={`gm-co${co.ways > 1 ? " two" : ""}${co.target ? " target" : ""}`} cx={x} cy={y} r={co.ways > 1 ? 10 : 8} />
                </g>
              );
            })}
          </g>
          <g>
            {L.frs.map((f) => {
              const [x, y] = L.frPos.get(f.id)!;
              return (
                <g key={f.id} className="gm-node" role="button" tabIndex={0} aria-label={`${f.name}. ${f.why}${f.isNew ? ". New this week" : ""}`} onClick={() => setFr({ f, hi: false })} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setFr({ f, hi: false }))} data-fr>
                  <title>{f.name}</title>
                  <circle className="gm-hit" cx={x} cy={y} r={34} />
                  {f.isNew && <circle className="gm-ring" cx={x} cy={y} r={28} />}
                  <circle className="gm-fr" cx={x} cy={y} r={21} />
                  <text className="gm-fl" x={x} y={y}>
                    {f.initials}
                  </text>
                </g>
              );
            })}
            <circle className="gm-you" r={32} />
            <text className="gm-yl">You</text>
          </g>
        </svg>
        {empty && (
          <div className="gm-empty">
            <h3 className="gw-big">No fractionals you know are on Merlin yet.</h3>
            <button type="button" className="m-btn m-btn-secondary gm-empty-go" onClick={openInviteKnown} data-empty-invite>
              Invite the fractionals you know
            </button>
          </div>
        )}
      </div>

      <div className="gm-legend" role="list" aria-label="What the map shows">
        <span role="listitem">
          <i className="fr" />A fractional you know
        </span>
        <span role="listitem">
          <i className="co" />A company with a warm path
        </span>
        <span role="listitem">
          <i className="two" />2 or more ways in
        </span>
        <span role="listitem">
          <i className="new" />
          New this week
        </span>
      </div>

      {!empty && (
        <div className="gm-lists">
          <div>
            <h3 className="gm-lh">Fractionals you know</h3>
            <ul className="gm-list">
              {m.frs.map((f) => (
                <li key={f.id}>
                  <button type="button" className="gm-row" onClick={() => setFr({ f, hi: false })}>
                    <Av name={f.name} s={36} />
                    <span className="gm-row-t">
                      <b>{f.name}</b>
                      <span>
                        {f.why}
                        {f.cos.length ? ` · opens ${f.cos.length === 1 ? "1 company" : `${f.cos.length} companies`}` : ""}
                      </span>
                    </span>
                    {f.isNew && <span className="gm-new">New</span>}
                    <Ic n="right" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {m.cos.length > 0 && (
            <div>
              <h3 className="gm-lh">Companies you have a way into</h3>
              <ul className="gm-list">
                {m.cos.map((co) => (
                  <li key={co.id}>
                    <CoRow co={co} onOpen={() => openCo(co)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {fr && <FrSheet f={fr.f} hi={fr.hi} cos={byId} onClose={() => setFr(null)} onCo={(co) => (setFr(null), openCo(co))} />}
    </section>
  );
}

function CoRow({ co, onOpen }: { co: MapCo; onOpen: () => void }) {
  return (
    <button type="button" className="gm-row" onClick={onOpen} data-co-row={co.locked ? "locked" : "named"}>
      <span className={`gm-dot${co.ways > 1 ? " two" : ""}`} aria-hidden />
      <span className="gm-row-t">
        <b>{co.name ?? co.about}</b>
        <span>
          {co.locked ? "Locked. " : ""}
          {co.ways > 1 ? `${co.ways} ways in` : "1 way in"}
          {co.target ? " · On your target list" : ""}
        </span>
      </span>
      {co.isNew && <span className="gm-new">New</span>}
      <Ic n="right" />
    </button>
  );
}

/** One fractional you know: Say hi (a message the member sends with their own tap) and the companies their seats open. */
function FrSheet({ f, hi, cos, onClose, onCo }: { f: MapFr; hi: boolean; cos: Map<string, MapCo>; onClose: () => void; onCo: (co: MapCo) => void }) {
  const c = useApp();
  const toast = useToast();
  const ref = useDialog(onClose);
  const first = f.name.split(" ")[0] || f.name;
  const [say, setSay] = useState<string | null>(hi ? `Hi ${first}, good to see you on Merlin. ` : null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!say?.trim()) return;
    setBusy(true);
    // Quiet: the error, if any, is said by the action call itself; on a yes, the line below.
    const r = await c.act({ type: "message.connect", memberId: f.id, text: say.trim() } as never, { quiet: true });
    setBusy(false);
    if (!r.ok) return;
    toast(r.message || `Sent. ${first} will see it in Messages.`);
    onClose();
    c.openPage("messages");
  };
  const list = f.cos.map((id) => cos.get(id)).filter((x): x is MapCo => !!x);
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-fr-h" data-fr-sheet>
        <div className="gw-sheet-h">
          <Av name={f.name} s={44} />
          <h2 className="m-h3" id="gm-fr-h">
            {f.name}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <p className="gw-note">{[f.title, f.why].filter(Boolean).join(" · ")}</p>
        {say === null ? (
          <button type="button" className="m-btn m-btn-primary gw-wide" onClick={() => setSay(`Hi ${first}, good to see you on Merlin. `)} data-say-hi>
            Say hi
          </button>
        ) : (
          <div className="gm-say">
            <label className="jri-l" htmlFor="gm-say">
              Your message to {first}
            </label>
            <textarea id="gm-say" className="input jri-note" rows={3} maxLength={600} value={say} onChange={(e) => setSay(e.target.value)} autoFocus />
            <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy || !say.trim()} onClick={() => void send()} data-say-send>
              {busy ? "Sending…" : `Send to ${first}`}
            </button>
          </div>
        )}
        <h3 className="gm-lh" id="gm-seats">
          {list.length ? `${first}'s seats open ${list.length === 1 ? "1 company" : `${list.length} companies`} for you` : `${first} has no seats on Merlin yet`}
        </h3>
        {list.length > 0 && (
          <ul className="gm-list">
            {list.map((co) => (
              <li key={co.id}>
                <CoRow co={co} onOpen={() => onCo(co)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
