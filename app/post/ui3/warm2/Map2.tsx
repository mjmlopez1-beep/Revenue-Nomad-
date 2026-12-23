"use client";

/**
 * Warm paths as a map: You in the middle, the closest few people around you, and the companies they open on the outside.
 * Every person and company is a real button in reading order. The map never draws everyone: past its limit it says how many
 * more there are and the list has them all.
 */
import { useMemo, useState } from "react";
import { plural, shortCo, type W2Map, type W2Zone } from "@/lib/paths/warm2Core";
import { Failed } from "../../states";
import { Av, Wait } from "../parts";
import { Logo } from "./bits";
import { useW2 } from "./data";

const W = 340;
const H = 520;
const CX = W / 2;
const CY = H / 2 - 8;
const ZONES: [W2Zone, string][] = [
  ["go", "Go now"],
  ["keep", "Keep warm"],
  ["find", "Find a way"],
];

interface Spot {
  x: number;
  y: number;
}
/** Points at even steps around an oval, from the top: even by angle would crowd its long sides. */
function around(n: number, rx: number, ry: number): (Spot & { t: number })[] {
  const M = 720;
  const pts = Array.from({ length: M + 1 }, (_, k) => {
    const t = (k / M) * 2 * Math.PI - Math.PI / 2;
    return { t, x: CX + rx * Math.cos(t), y: CY + ry * Math.sin(t) };
  });
  const run = [0];
  for (let k = 1; k <= M; k++) run.push(run[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
  return Array.from({ length: n }, (_, k) => pts[run.findIndex((d) => d >= (k / n) * run[M])]);
}

export function layout(d: Pick<W2Map, "people" | "companies">) {
  const mine = d.people.filter((p) => !p.isNew);
  const fresh = d.people.filter((p) => p.isNew);
  const isMine = new Set(mine.map((p) => p.id));
  // Each company sits by the first person who opens it, so lines stay short and seldom cross.
  const home = (via: string[]) => mine.findIndex((p) => p.id === via.find((v) => isMine.has(v)));
  const cos = d.companies.map((c) => ({ c, h: home(c.via) })).sort((a, b) => (a.h < 0 ? 99 : a.h) - (b.h < 0 ? 99 : b.h));
  const ring = around(Math.max(cos.length, 1), 134, 206);
  const at = new Map<string, Spot>();
  cos.forEach(({ c }, k) => at.set(c.id, ring[k]));
  const people = mine
    .map((p, k) => ({ p, ts: cos.flatMap((x, n) => (x.h === k ? [n] : [])) }))
    .filter((x) => x.ts.length);
  people.forEach(({ p, ts }, k) => {
    const near = people.length > 5 && k % 2 ? 0.66 : 1;
    // The oval's own step at the middle of their companies, a third of the way out.
    const o = ring[Math.floor((ts[0] + ts[ts.length - 1]) / 2)];
    const o2 = ring[Math.ceil((ts[0] + ts[ts.length - 1]) / 2)];
    const t = Math.atan2((o.y + o2.y) / 2 - CY, (o.x + o2.x) / 2 - CX);
    at.set(p.id, { x: CX + 74 * near * Math.cos(t), y: CY + (near < 1 ? 78 : 124) * Math.sin(t) });
  });
  fresh.forEach((p, k) => {
    const c = d.companies.find((x) => x.via.includes(p.id));
    const o = c && at.get(c.id);
    if (o) at.set(p.id, { x: CX + (o.x - CX) * 0.52 + (k % 2 ? 22 : -10), y: CY + (o.y - CY) * 0.62 });
  });
  return { at, people: people.map((x) => x.p), fresh: fresh.filter((p) => at.has(p.id)), cos: cos.map((x) => x.c) };
}

export function MapView({ onPerson, onCo, onAll }: { onPerson: (id: string) => void; onCo: (id: string) => void; onAll: () => void }) {
  const r = useW2<W2Map>("map");
  const [only, setOnly] = useState<W2Zone | null>(null);
  const [meet, setMeet] = useState(false);
  const d = r.data;
  const l = useMemo(() => (d ? layout(d) : null), [d]);
  if (!d || !l) return r.failed ? <Failed what="The map" line={r.failed} retry={r.reload} /> : <Wait line="Drawing your map" shape="lines" rows={6} />;
  if (!l.cos.length) return <p className="m-panel m-panel-b w2-pad">No company is on your map yet.</p>;
  const dim = (id: string, via?: string[]): boolean => {
    if (via) return only ? d.companies.find((c) => c.id === id)?.zone !== only : meet && !via.some((v) => l.fresh.some((p) => p.id === v));
    if (only) return !d.companies.some((c) => c.zone === only && c.via.includes(id));
    return meet && !l.fresh.some((p) => p.id === id);
  };
  const people = [...l.people, ...(meet ? l.fresh : [])];
  const pos = (id: string) => ({ left: `${(l.at.get(id)!.x / W) * 100}%`, top: `${(l.at.get(id)!.y / H) * 100}%` });
  const zoneSay = (z: W2Zone | null) => ZONES.find(([k]) => k === z)?.[1] ?? "";
  const more = [d.more.people ? `${d.more.people.toLocaleString("en-US")} more ${d.more.people === 1 ? "person" : "people"}` : null, d.more.companies ? plural(d.more.companies, "more company", "more companies") : null].filter(Boolean).join(" and ");
  return (
    <section className="m-panel w2-map" aria-label="Your map">
      <div className="w2-map-d" role="group" aria-label="You, the people you know and the companies they open">
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {people.map((p) => {
            const a = l.at.get(p.id)!;
            return <line key={p.id} x1={CX} y1={CY} x2={a.x} y2={a.y} className={`${p.isNew ? "new" : "me"}${dim(p.id) ? " dim" : ""}`} />;
          })}
          {l.cos.flatMap((c) =>
            c.via.map((v) => {
              const p = people.find((x) => x.id === v);
              const a = p && l.at.get(p.id);
              const b = l.at.get(c.id)!;
              return p && a ? <line key={`${c.id}${v}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`${p.isNew ? "new" : c.zone ?? ""}${dim(c.id, c.via) || dim(p.id) ? " dim" : ""}`} /> : null;
            }),
          )}
        </svg>
        <span className="w2-node you" style={{ left: "50%", top: `${(CY / H) * 100}%` }}>
          <i>You</i>
        </span>
        {people.map((p) => (
          <button key={p.id} type="button" className={`w2-node person ${p.isNew ? "new" : "warm"}${dim(p.id) ? " dim" : ""}`} style={pos(p.id)} onClick={() => onPerson(p.id)} aria-label={`${p.name}${p.isNew ? ", new to you" : ""}`} title={p.name}>
            <i>
              <Av name={p.name} s={30} id={p.member} />
            </i>
            <em>{p.first}</em>
          </button>
        ))}
        {l.cos.map((c) => (
          <button key={c.id} type="button" className={`w2-node co ${c.zone ?? ""}${dim(c.id, c.via) ? " dim" : ""}`} style={pos(c.id)} onClick={() => onCo(c.id)} aria-label={`${c.name ?? "Locked company"}, ${zoneSay(c.zone)}`} title={c.name ?? undefined}>
            <i>
              <Logo co={c} s={32} />
            </i>
            <em>{c.name ? shortCo(c.name) : "Locked"}</em>
          </button>
        ))}
      </div>
      <div className="w2-map-k" role="group" aria-label="Show on the map">
        {ZONES.filter(([z]) => d.counts[z] > 0).map(([z, t]) => (
          <button key={z} type="button" className={`m-btn m-btn-secondary ${z}`} aria-pressed={only === z} onClick={() => (setMeet(false), setOnly(only === z ? null : z))}>
            <i aria-hidden="true" />
            {`${d.counts[z].toLocaleString("en-US")} ${t}`}
          </button>
        ))}
      </div>
      {l.fresh.length ? (
        <button type="button" className="m-btn m-btn-secondary w2-wide" aria-pressed={meet} onClick={() => (setOnly(null), setMeet(!meet))}>
          {meet ? "Hide new people" : "Show people to meet"}
        </button>
      ) : null}
      {more ? (
        <p className="w2-more">
          {`And ${more}.`}
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onAll}>
            See the list
          </button>
        </p>
      ) : null}
    </section>
  );
}
