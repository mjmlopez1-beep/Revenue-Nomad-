"use client";

/**
 * Your map (lib/grow.ts growMap), first on My Network: you in the middle, the fractionals you're connected with on
 * the inner ring (in both your contacts, joined from your invite, or referral partners), and on the outer ring every
 * company with a warm path, in three layers (lib/paths/layers.ts): You know them, Connected on Merlin, Their line of
 * sight. The warm paths number is the one Ways in, Home's tile, the weekly email and the bell show.
 *
 * Every node taps through: a fractional opens their card (Say hi, which sends nothing until the member taps Send, the
 * companies their seats open, and how many they can reach someone at); a company opens its record. A line-of-sight
 * company says only "<First> can reach someone at this company", with "Ask <First> for an intro" (a message the
 * member edits and sends with their own tap), never who. Someone the member knows there who isn't on Merlin gets
 * "Invite <First> to make this path stronger" (the single invite, its daily room and caps). On Free a company still
 * locked is described (industry, size), never named. The same nodes are listed below the drawing as 44px rows.
 */
import { useEffect, useMemo, useState } from "react";
import type { MapView } from "@/lib/grow";
import { COLD_STOP, LAYER_SAY, SIGHT_MAP_LINE, nudgeWords, sightAsk, sightWords, type MapCo, type MapFr, type MapNudge } from "@/lib/growCore";
import type { GrowNote } from "@/lib/grow";
import { LAYER_WORDS, type WarmLayer } from "@/lib/paths/types";
import { loadGrowMap, loadGrowNote, openInviteKnown, sendInvite } from "../growStore";
import { FavorCard } from "./JourneyInvite";
import { takeOpenedGrow, useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { Ic } from "./icons";
import { Av } from "./parts";
import { useDialog } from "./work/parts";
import { Failed, Loading } from "../states";
import "./grow.css";

const R1 = 118;
const R2 = 228;
/** Companies drawn on the ring; the rest are in the list under it. */
const RING_MAX = 36;
const FR_MAX = 14;

const pt = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
const coLabel = (c: MapCo) => c.name ?? c.about;

/** Where each node sits: companies evenly round the outer ring, each fractional at the middle of the companies it opens. */
function layout(m: Omit<MapView, "frs"> & { frs: FrSeen[] }) {
  // Round the ring in the order of the fractionals who open them, so each one's lines stay short.
  const frOrder = new Map(m.frs.map((f, i) => [f.id, i]));
  const firstVia = (c: MapCo) => Math.min(99, ...[...c.via, ...c.sight].map((v) => frOrder.get(v) ?? 99));
  const cos = m.cos.slice(0, RING_MAX).sort((a, b) => firstVia(a) - firstVia(b) || b.ways - a.ways);
  const n = Math.max(cos.length, 12);
  const ang = new Map(cos.map((c, i) => [c.id, ((-90 + (i * 360) / n) * Math.PI) / 180]));
  const frs = m.frs.slice(0, FR_MAX);
  const taken: number[] = [];
  const frPos = new Map<string, [number, number]>();
  frs.forEach((f, i) => {
    let sx = 0;
    let sy = 0;
    for (const id of [...f.cos, ...f.seen]) {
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

/** Each fractional with the companies on the map they can reach someone at (layer 3), by id. */
const withSeen = (m: MapView) => m.frs.map((f) => ({ ...f, seen: m.cos.filter((c) => c.layer === 3 && c.sight.includes(f.id)).map((c) => c.id) }));
type FrSeen = ReturnType<typeof withSeen>[number];
const LAYERS: WarmLayer[] = [2, 1, 3];
const n = (x: number) => x.toLocaleString("en-US");

/** Your map's read, as the page that shows it holds it: the map, or what went wrong, and Try again. */
export interface GrowMapRead {
  m: MapView | null;
  err: string | null;
  retry: () => void;
}

/**
 * Your map's read, started by the page that shows the map (My Network) together with its own, so the page draws once,
 * the map in its place, when both are here: never the page without the map and then the map pushing it down.
 */
export function useGrowMap(): GrowMapRead {
  const [s, setS] = useState<{ m: MapView | null; err: string | null }>({ m: null, err: null });
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    let live = true;
    void loadGrowMap().then((r) => {
      if (!live) return;
      setS("error" in r ? { m: null, err: r.error } : { m: r, err: null });
    });
    return () => {
      live = false;
    };
  }, [ask]);
  return useMemo(() => ({ ...s, retry: () => (setS({ m: null, err: null }), setAsk((n) => n + 1)) }), [s]);
}

export function GrowMap({ read }: { read: GrowMapRead }) {
  const c = useApp();
  const { m, err } = read;
  const [fr, setFr] = useState<{ f: MapFr; say?: string } | null>(null);
  const [nudge, setNudge] = useState<MapNudge | null>(null);
  useEffect(() => {
    if (!m) return;
    // From a "you already know each other" email: their card opens (Say hi, or their seats).
    const hi = takeOpenedGrow("hi");
    const seats = takeOpenedGrow("seats");
    const f = m.frs.find((x) => x.id === (hi || seats));
    if (f) setFr({ f, say: hi ? `Hi ${f.name.split(" ")[0] || f.name}, good to see you on Merlin. ` : undefined });
  }, [m]);
  const L = useMemo(() => (m ? layout({ ...m, frs: withSeen(m) }) : null), [m]);
  // A failed read says so in the map's place, with Try again (states.tsx): never a map that is there and then gone.
  if (err)
    return (
      <section className="m-panel gm" data-grow-map="failed">
        <Failed what="Your map" retry={read.retry} />
      </section>
    );
  // While it is on its way (Try again), the map's own shape in bones, at its size.
  if (!m || !L)
    return (
      <div data-grow-map="loading">
        <Loading line="Drawing your map" shape="map" retry={read.retry} />
      </div>
    );
  const k = m.counts;
  const openCo = (co: MapCo) => c.openCompany(co.id);
  const byId = new Map(m.cos.map((x) => [x.id, x]));
  const empty = !m.frs.length;
  const frById = new Map(m.frs.map((x) => [x.id, x]));
  const firstOf = (id: string) => {
    const name = frById.get(id)?.name ?? "";
    return name.split(" ")[0] || name;
  };
  const ask = (co: MapCo) => {
    const f = frById.get(co.sight[0]);
    if (f) setFr({ f, say: sightAsk(f.name, co.name, co.about) });
  };
  const nudgesBy = new Map<string, MapNudge[]>();
  for (const x of m.nudges) nudgesBy.set(x.co, [...(nudgesBy.get(x.co) ?? []), x]);
  const byLayer = (l: WarmLayer) => m.cos.filter((x) => x.layer === l);
  const layerN: Record<WarmLayer, number> = { 1: k.known + k.held, 2: k.linked, 3: k.sight };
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
          {/* Fractionals the member is connected to on Merlin (lib/paths/links.ts). People they know who work fractionally and are not on Merlin yet are the invite list's count, said apart (QA audit DATA-6: 0 here beside "16 fractionals you know" there). */}
          <span>{k.fractionals === 1 ? "fractional you know on Merlin" : "fractionals you know on Merlin"}</span>
        </div>
        <div role="listitem">
          <b data-n="paths">{k.paths.toLocaleString("en-US")}</b>
          <span>{k.paths === 1 ? "warm path" : "warm paths"}</span>
        </div>
        {LAYERS.map((l) => (
          <div key={l} role="listitem" className={`gm-l${l}`}>
            <b data-n={`layer${l}`}>{n(layerN[l])}</b>
            <span>{LAYER_WORDS[l]}</span>
          </div>
        ))}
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
                  {f.seen.map((id) => {
                    const a = L.ang.get(id);
                    if (a === undefined) return null;
                    const q = pt(a, R2);
                    return <line key={`s${id}`} className="gm-e3" x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />;
                  })}
                </g>
              );
            })}
          </g>
          <g>
            {L.cos
              .filter((co) => co.layer === 1)
              .map((co) => {
                const q = pt(L.ang.get(co.id)!, R2 - 22);
                return <line key={co.id} className="gm-e0" x1={0} y1={0} x2={q[0]} y2={q[1]} />;
              })}
          </g>
          <g>
            {L.cos.map((co) => {
              const [x, y] = pt(L.ang.get(co.id)!, R2);
              return (
                <g key={co.id} className="gm-node" role="button" tabIndex={0} aria-label={`${coLabel(co)}. ${LAYER_WORDS[co.layer]}. ${co.ways > 1 ? `${co.ways} ways in` : "1 way in"}${co.isNew ? ". New this week" : ""}`} onClick={() => openCo(co)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openCo(co))} data-co={co.locked ? "locked" : "named"}>
                  <title>{coLabel(co)}</title>
                  <circle className="gm-hit" cx={x} cy={y} r={30} />
                  {co.isNew && <circle className="gm-ring" cx={x} cy={y} r={15} />}
                  <circle className={`gm-co l${co.layer}${co.target ? " target" : ""}`} cx={x} cy={y} r={co.ways > 1 ? 11 : 8} />
                </g>
              );
            })}
          </g>
          <g>
            {L.frs.map((f) => {
              const [x, y] = L.frPos.get(f.id)!;
              return (
                <g key={f.id} className="gm-node" role="button" tabIndex={0} aria-label={`${f.name}. ${f.why}${f.isNew ? ". New this week" : ""}`} onClick={() => setFr({ f })} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setFr({ f }))} data-fr>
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
        {empty && !m.cos.length && (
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
        {LAYERS.map((l) => (
          <span key={l} role="listitem">
            <i className={`l${l}`} />
            {LAYER_WORDS[l]}
          </span>
        ))}
        <span role="listitem" className="gm-sight" data-sight-line>
          {LAYER_WORDS[3]}: {SIGHT_MAP_LINE}
        </span>
        <span role="listitem">
          <i className="new" />
          New this week
        </span>
      </div>

      {m.partial && (
        <p className="gw-note" role="status" data-map-partial>
          Some lines of sight are still coming in. Look again soon.
        </p>
      )}

      {(m.frs.length > 0 || m.cos.length > 0) && (
        <div className="gm-lists">
          {m.frs.length > 0 && (
            <div>
              <h3 className="gm-lh">Fractionals you're connected with</h3>
              <ul className="gm-list">
                {withSeen(m).map((f) => (
                  <li key={f.id}>
                    <button type="button" className="gm-row" onClick={() => setFr({ f })}>
                      <Av name={f.name} s={36} />
                      <span className="gm-row-t">
                        <b>{f.name}</b>
                        <span>
                          {f.why}
                          {f.cos.length ? ` · opens ${f.cos.length === 1 ? "1 company" : `${n(f.cos.length)} companies`}` : ""}
                          {f.seen.length ? ` · can reach someone at ${f.seen.length === 1 ? "1 more" : `${n(f.seen.length)} more`}` : ""}
                        </span>
                      </span>
                      {f.isNew && <span className="gm-new">New</span>}
                      <Ic n="right" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {LAYERS.map((l) => {
            const list = byLayer(l);
            if (!list.length) return null;
            return (
              <div key={l} data-layer-list={l}>
                <h3 className="gm-lh">
                  <i className={`gm-dot l${l}`} aria-hidden />
                  {LAYER_WORDS[l]} <span className="gm-lh-n">{n(layerN[l])}</span>
                </h3>
                <ul className="gm-list">
                  {list.map((co) => (
                    <li key={co.id}>
                      <CoRow co={co} line={co.layer === 3 ? sightWords(firstOf(co.sight[0])).line : undefined} onOpen={() => openCo(co)} />
                      {co.layer === 3 && co.sight[0] && (
                        <button type="button" className="m-btn m-btn-secondary gm-act" onClick={() => ask(co)} data-ask-intro>
                          {sightWords(firstOf(co.sight[0])).ask}
                        </button>
                      )}
                      {(nudgesBy.get(co.id) ?? []).slice(0, 1).map((x) => (
                        <button key={x.id} type="button" className="m-btn m-btn-secondary gm-act" onClick={() => setNudge(x)} data-nudge>
                          <Ic n="plus" />
                          {nudgeWords(x.first)}
                        </button>
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {k.held > 0 && (
            <p className="gw-note" data-held>
              {k.held === 1 ? "1 more at a locked company. Open it to see." : `${n(k.held)} more at locked companies. Open them to see.`}
            </p>
          )}
          {m.more > 0 && <p className="gw-note">{n(m.more)} more are counted above. Ways in lists them all.</p>}
        </div>
      )}

      {fr && <FrSheet f={fr.f} say0={fr.say} cos={byId} onClose={() => setFr(null)} onCo={(co) => (setFr(null), openCo(co))} />}
      {nudge && <NudgeSheet x={nudge} room={m.inviteRoom} onClose={() => setNudge(null)} />}
    </section>
  );
}

function CoRow({ co, line, onOpen }: { co: MapCo; line?: string; onOpen: () => void }) {
  return (
    <button type="button" className="gm-row" onClick={onOpen} data-co-row={co.locked ? "locked" : "named"} data-layer={co.layer}>
      <span className={`gm-dot l${co.layer}`} aria-hidden />
      <span className="gm-row-t">
        <b>{co.name ?? co.about}</b>
        <span>
          {co.locked ? "Locked. " : ""}
          {line ?? LAYER_SAY[co.layer].short}
          {co.ways > 1 ? ` · ${co.ways} ways in` : ""}
          {co.target ? " · On your target list" : ""}
        </span>
      </span>
      {co.isNew && <span className="gm-new">New</span>}
      <Ic n="right" />
    </button>
  );
}

/** One fractional you know: Say hi (a message the member sends with their own tap) and the companies their seats open. */
function FrSheet({ f, say0, cos, onClose, onCo }: { f: MapFr; say0?: string; cos: Map<string, MapCo>; onClose: () => void; onCo: (co: MapCo) => void }) {
  const c = useApp();
  const toast = useToast();
  const ref = useDialog(onClose);
  const first = f.name.split(" ")[0] || f.name;
  const [say, setSay] = useState<string | null>(say0 ?? null);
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
  const seen = [...cos.values()].filter((x) => x.layer === 3 && x.sight.includes(f.id));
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
        {seen.length > 0 && (
          <>
            <h3 className="gm-lh">
              {first} can reach someone at {seen.length === 1 ? "1 more company" : `${n(seen.length)} more companies`}
            </h3>
            <ul className="gm-list">
              {seen.map((co) => (
                <li key={co.id}>
                  <CoRow co={co} line={sightWords(first).line} onOpen={() => onCo(co)} />
                  <button type="button" className="m-btn m-btn-secondary gm-act" onClick={() => setSay(sightAsk(f.name, co.name, co.about))} data-ask-intro>
                    {sightWords(first).ask}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

/** Invite <First> to make this path stronger: the single invite (lib/grow.ts, the same note, room and caps), sent only on the member's tap. */
function NudgeSheet({ x, room, onClose }: { x: MapNudge; room: number; onClose: () => void }) {
  const ref = useDialog(onClose);
  const [note, setNote] = useState<GrowNote | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void loadGrowNote({ cand: x.id }).then((r) => live && ("error" in r ? setErr(r.error) : setNote(r)));
    return () => {
      live = false;
    };
  }, [x.id]);
  const send = async () => {
    setBusy(true);
    const r = await sendInvite({ cand: x.id, how: "send" });
    setBusy(false);
    if (r.error) return setErr(r.error);
    setSent(r.message ?? `Sent. Merlin lets you know when ${x.first} joins.`);
  };
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-nudge-h" data-nudge-sheet>
        <div className="gw-sheet-h">
          <Av name={x.first} s={44} />
          <h2 className="m-h3" id="gm-nudge-h">
            {nudgeWords(x.first)}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <p className="gw-note">When {x.first} joins and you connect, this company moves up to {LAYER_WORDS[2]}.</p>
        {err && (
          <p className="jri-err" role="alert">
            {err}
          </p>
        )}
        {!note && !err && <p className="gw-note">Getting your invite ready…</p>}
        {note && <FavorCard note={note} sent={sent} />}
        {note && !sent && (note.canSend && room > 0 ? (
          <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy} onClick={() => void send()} data-nudge-send>
            {busy ? "Sending…" : `Send to ${x.first}`}
          </button>
        ) : (
          <p className="gw-room" role="status">
            {room <= 0 ? "You've sent today's invites. More tomorrow." : note.why ?? "Merlin can't email them from here."}
          </p>
        ))}
      </div>
    </div>
  );
}
