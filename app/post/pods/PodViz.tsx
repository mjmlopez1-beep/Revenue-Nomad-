"use client";
/**
 * Pods' two pictures: Who's closest (one company, one row per pod-mate) and the Network map (the pod's combined reach).
 * Every line is a smooth cubic curve (lib/pods/core.ts curve) that leaves the avatar horizontally and eases into the
 * company node; line thickness says 1, 2, or 3 or more of you. Every number comes from the pod's own data.
 */
import { Avatar } from "../../ui/Avatar";
import { CLOSEST_COLUMNS, CLOSEST_ROOM, LEVEL_SAY, bend, closestLine, curve, strokeFor, type PodLevel } from "@/lib/pods/core";
import type { MateView, PodPageView, TargetView } from "./api";
import { Logo } from "./parts";

export { LEVEL_SAY };
/** Each line in its own ring's color (pods.css .pd-ring-*), so the ring, the line and the legend are one color. */
const LINE: Record<PodLevel, string> = { inside: "#183329", worked: "#3f8f4a", knows: "#e9a92c", two: "#8a5f0e", none: "#c9d0cc" };

export function Ring({ m, level, s = 40 }: { m: MateView; level: PodLevel; s?: number }) {
  return (
    <span className={`pd-ring pd-ring-${level}`} title={`${m.first}: ${LEVEL_SAY[level]}`}>
      <Avatar name={m.name} id={m.id} pic={m.pic} s={s} label={m.first} />
    </span>
  );
}

export function Legend() {
  return (
    <ul className="pd-legend" aria-label="What each ring means">
      {(["inside", "worked", "knows", "two", "none"] as PodLevel[]).map((l) => (
        <li key={l}>
          <span className={`pd-dot pd-dot-${l}`} aria-hidden="true" />
          {LEVEL_SAY[l]}
        </li>
      ))}
    </ul>
  );
}

/** Who's closest: one row per pod-mate, placed in the column of their closest path, a curve from each into the company. */
export function Closest({ t, members }: { t: TargetView; members: MateView[] }) {
  // A long first name and its words need two lines beside the company (pods.css .pd-cl-who): every row then grows, and the
  // faces sit lower, so nothing runs behind the company or under a face.
  const tall = members.some((m) => closestLine(m.me ? "You" : m.first, t.ties.find((y) => y.mate === m.id)?.level ?? "none") > CLOSEST_ROOM);
  const ROW = tall ? 116 : 96;
  const AV = tall ? 80 : 58;
  const H = members.length * ROW;
  // Columns in percent of the width. Inside now stays well left of the company node, so a line never doubles back.
  const X: Record<PodLevel, number> = { none: 6, two: 26, knows: 42, worked: 58, inside: 72 };
  const NODE = 92;
  const cy = H / 2;
  const levelOf = (m: MateView) => t.ties.find((y) => y.mate === m.id)?.level ?? "none";
  const sameCount = (l: PodLevel) => members.filter((m) => levelOf(m) === l).length;
  // The viewBox is 100 wide so x reads in percent; the height is in pixels, drawn as is.
  return (
    <div className="pd-closest">
      <div className="pd-cl-cols" aria-hidden="true">
        {CLOSEST_COLUMNS.map((c) => (
          <span key={c.level} style={{ left: `${X[c.level]}%` }}>
            {c.label}
          </span>
        ))}
      </div>
      <div className="pd-cl-body" style={{ height: H }}>
        <svg className="pd-cl-svg" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {members.map((m, i) => {
            const l = levelOf(m);
            if (l === "none") return null;
            const y = i * ROW + AV;
            return (
              <path
                key={m.id}
                d={curve(X[l] + 3, y, NODE - 4, Math.abs(y - cy) < 6 ? cy + 6 : cy)}
                fill="none"
                stroke={LINE[l]}
                strokeWidth={strokeFor(sameCount(l))}
                strokeDasharray={l === "two" ? "6 6" : undefined}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
        {members.map((m, i) => {
          const l = levelOf(m);
          return (
            <div key={m.id} className="pd-cl-row" style={{ top: i * ROW, height: ROW }}>
              <div className="pd-cl-who">
                <b>{m.me ? "You" : m.first}</b> {LEVEL_SAY[l]}
              </div>
              <div className="pd-cl-av" style={{ left: `${X[l]}%`, top: AV }}>
                <Ring m={m} level={l} s={44} />
              </div>
            </div>
          );
        })}
        <div className="pd-cl-node" style={{ left: `${NODE}%`, top: cy }}>
          <Logo t={t} lg />
          <span className="pd-cl-name">{t.name}</span>
        </div>
      </div>
    </div>
  );
}

/** The Network map: pod-mates in a ring, the closest companies in the middle; 3 or more of you glow and are bigger. */
export function NetworkMap({ pod, shown }: { pod: PodPageView; shown: TargetView[] }) {
  const S = 600;
  const c = S / 2;
  const ms = pod.members;
  const R = 250;
  const mp = new Map(ms.map((m, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, ms.length);
    return [m.id, { x: c + R * Math.cos(a), y: c + R * Math.sin(a) }] as const;
  }));
  const cp = new Map(shown.map((t, i) => {
    if (i === 0) return [t.id, { x: c, y: c }] as const;
    const ring = i <= 5 ? 95 : 170;
    const k = i <= 5 ? i - 1 : i - 6;
    const n = i <= 5 ? Math.min(5, shown.length - 1) : Math.max(1, shown.length - 6);
    const a = -Math.PI / 2 + Math.PI / n + (k * 2 * Math.PI) / n;
    return [t.id, { x: c + ring * Math.cos(a), y: c + ring * Math.sin(a) }] as const;
  }));
  const pct = (v: number) => `${(v / S) * 100}%`;
  return (
    <div className="pd-map">
      <svg viewBox={`0 0 ${S} ${S}`} className="pd-map-svg" aria-hidden="true">
        <circle cx={c} cy={c} r={R} fill="none" stroke="#dde2df" strokeDasharray="3 6" />
        {shown.flatMap((t) =>
          t.ties.map((y) => {
            const a = mp.get(y.mate);
            const b = cp.get(t.id);
            if (!a || !b) return null;
            const three = t.together >= 3;
            // A pod-mate in line with a company bends in to the node's edge: further on a big node, so the bend shows.
            const e = bend(a.x, a.y, b.x, b.y, three ? 20 : 8);
            return <path key={`${t.id}-${y.mate}`} d={curve(a.x, a.y, e.x, e.y)} fill="none" stroke={three ? "#e9a92c" : "#c9d0cc"} strokeOpacity={three ? 0.9 : 0.8} strokeWidth={strokeFor(t.together)} strokeLinecap="round" strokeDasharray={y.level === "two" ? "5 6" : undefined} />;
          }),
        )}
      </svg>
      {shown.map((t) => {
        const p = cp.get(t.id)!;
        const big = t.together >= 3;
        return (
          <div key={t.id} className={`pd-map-co${big ? " big" : t.together === 2 ? " two" : ""}`} style={{ left: pct(p.x), top: pct(p.y) }}>
            <span className="pd-map-n">{big || t.together === 2 ? t.together : ""}</span>
            <span className="pd-map-cn">{t.name}</span>
          </div>
        );
      })}
      {ms.map((m) => {
        const p = mp.get(m.id)!;
        return (
          <div key={m.id} className="pd-map-m" style={{ left: pct(p.x), top: pct(p.y) }}>
            <Avatar name={m.name} id={m.id} pic={m.pic} s={52} label={m.first} />
            <b>{m.me ? "You" : m.first}</b>
          </div>
        );
      })}
    </div>
  );
}
