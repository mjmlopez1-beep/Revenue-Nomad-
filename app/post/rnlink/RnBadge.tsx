"use client";

/**
 * Revenue Nomad's reputation seal, as their public profile page draws it (owner, 2026-12-22: the real one, never one Merlin
 * made up): a hexagon a level with the score in it, and beside it the level and "Reputation Index". The same shapes, colors,
 * strokes and sizes for all five levels, light and dark (rnBadge.css). The level and the score come together from their API
 * (lib/rnlink/badge.ts badgeOf); with either missing, nothing shows.
 *
 * Their page calls the first level "Emerging" and their API calls the same one (50 to 59.99) "Verified": the API's word shows.
 */
import { useId, type ReactNode } from "react";
import { badgeOf, type BadgeLevel } from "@/lib/rnlink/badge";
import "./rnBadge.css";

const r2 = (n: number) => +n.toFixed(2);
const hex = (r: number): [number, number][] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((-90 + 60 * i) * Math.PI) / 180;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  });
const hexPath = (r: number) => `M${hex(r).map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;

/** The six gold faces between the edge and the middle (Elite and Apex), each lit from the top left. */
const FACE = [3, 5, 6, 4, 2, 1];
function Bevel({ inner }: { inner: number }) {
  const o = hex(48);
  const n = hex(inner);
  return (
    <>
      {o.map(([x, y], i) => {
        const j = (i + 1) % 6;
        return <path key={i} d={`M${r2(x)} ${r2(y)}L${r2(o[j][0])} ${r2(o[j][1])}L${r2(n[j][0])} ${r2(n[j][1])}L${r2(n[i][0])} ${r2(n[i][1])}Z`} fill={`var(--tb-au-${FACE[i]})`} />;
      })}
    </>
  );
}

const INK: Record<BadgeLevel, string> = { Verified: "emg", Proven: "prv", Trusted: "tru", Elite: "eli", Apex: "apx" };

function seal(level: BadgeLevel, px: number, id: string): ReactNode {
  // One screen pixel in the drawing's own units.
  const u = 100 / px;
  if (level === "Verified") {
    const w = r2(Math.max(1.25, 0.03 * px) * u);
    return <path d={hexPath(48 - w / 2)} fill="var(--tb-emg-fill)" stroke="var(--tb-emg-line)" strokeWidth={w} strokeLinejoin="round" />;
  }
  if (level === "Proven") {
    const w = r2(u);
    return <path d={hexPath(48 - w / 2)} fill="var(--tb-prv-fill)" stroke="var(--tb-prv-edge)" strokeWidth={w} strokeLinejoin="round" />;
  }
  if (level === "Trusted") {
    const small = px < 32;
    const inset = r2((small ? Math.max(3.3, 0.17 * px) : Math.max(2.5, 0.085 * px)) * u);
    const w = r2((small ? Math.max(1.8, 0.09 * px) : Math.max(1.4, 0.03 * px)) * u);
    return (
      <>
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--tb-tru-1)" />
            <stop offset="1" stopColor="var(--tb-tru-2)" />
          </linearGradient>
        </defs>
        <path d={hexPath(48)} fill={`url(#${id}-g)`} />
        <path d={hexPath(48 - inset)} fill="none" stroke="var(--tb-tru-ring)" strokeWidth={w} strokeLinejoin="round" />
      </>
    );
  }
  if (level === "Elite") {
    const inner = 48 - r2(Math.max(2.4, 0.1 * px) * u);
    return (
      <>
        <defs>
          <linearGradient id={`${id}-f`} x1=".1" y1="0" x2=".9" y2="1">
            <stop offset="0" stopColor="var(--tb-eli-face-1)" />
            <stop offset=".5" stopColor="var(--tb-eli-face-2)" />
            <stop offset="1" stopColor="var(--tb-eli-face-3)" />
          </linearGradient>
          <clipPath id={`${id}-o`}>
            <path d={hexPath(48)} />
          </clipPath>
        </defs>
        <Bevel inner={inner} />
        <path d={hexPath(inner)} fill={`url(#${id}-f)`} />
        <path d={hexPath(48 - r2(0.5 * u))} fill="none" stroke="var(--tb-au-edge)" strokeWidth={r2(u)} strokeLinejoin="round" strokeOpacity=".9" />
        {px >= 32 ? (
          <g clipPath={`url(#${id}-o)`}>
            <path className="rn-seal-sheen" d="M-30 110L0 -10L22 -10L-8 110Z" fill="#fff" fillOpacity=".35" />
          </g>
        ) : null}
      </>
    );
  }
  const inner = 48 - r2(Math.max(2.6, 0.095 * px) * u);
  // The four-point star over the number.
  const y = inner > 40 ? 22.5 : 24;
  const e = 0.28 * 4.2;
  const star = `M${r2(50)} ${r2(y - 4.2)}Q${r2(50 + e)} ${r2(y - e)} ${r2(54.2)} ${r2(y)}Q${r2(50 + e)} ${r2(y + e)} ${r2(50)} ${r2(y + 4.2)}Q${r2(50 - e)} ${r2(y + e)} ${r2(45.8)} ${r2(y)}Q${r2(50 - e)} ${r2(y - e)} ${r2(50)} ${r2(y - 4.2)}Z`;
  return (
    <>
      <defs>
        <radialGradient id={`${id}-s`} cx=".5" cy=".4" r=".62">
          <stop offset="0" stopColor="var(--tb-apx-1)" />
          <stop offset="1" stopColor="var(--tb-apx-2)" />
        </radialGradient>
        <clipPath id={`${id}-o`}>
          <path d={hexPath(48)} />
        </clipPath>
      </defs>
      <Bevel inner={inner} />
      <path d={hexPath(inner)} fill={`url(#${id}-s)`} />
      {px >= 32 ? <path d={hexPath(inner - r2(1.6 * u))} fill="none" stroke="var(--tb-au-3)" strokeOpacity=".45" strokeWidth={r2(0.75 * u)} strokeLinejoin="round" /> : null}
      <path d={hexPath(48 - r2(0.5 * u))} fill="none" stroke="var(--tb-au-edge)" strokeWidth={r2(u)} strokeLinejoin="round" />
      {px >= 56 ? <path d={star} fill="var(--tb-apx-ink)" /> : null}
      {px >= 32 ? (
        <g clipPath={`url(#${id}-o)`}>
          <path className="rn-seal-sheen" d="M-30 110L0 -10L16 -10L-14 110Z" fill="#fff" fillOpacity=".16" />
        </g>
      ) : null}
    </>
  );
}

/** `words`: the level and "Reputation Index" beside the seal, as on their profile page (72 px there, 40 in their lists). */
export function RnBadge({ badge, score, px = 72, words = false }: { badge: string | null | undefined; score: number | null | undefined; px?: number; words?: boolean }) {
  const id = `rn-seal-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const b = badgeOf(badge, score);
  if (!b) return null;
  const label = `${b.level}, Reputation Index ${b.score}`;
  return (
    <span className="rn-badge" data-rn-badge={b.level}>
      <svg className="rn-seal" data-level={b.level} data-size={px < 32 ? "s" : px < 56 ? "m" : "l"} width={px} height={px} viewBox="0 0 100 100" role="img" aria-label={label}>
        {seal(b.level, px, id)}
        {px < 32 ? null : (
          <text x="50" y="51.5" textAnchor="middle" dominantBaseline="central" style={{ fontSize: String(b.score).length > 2 ? 28 : 34, fontWeight: b.level === "Elite" || b.level === "Apex" ? 900 : 800, fill: `var(--tb-${INK[b.level]}-ink)` }}>
            {b.score}
          </text>
        )}
      </svg>
      {words ? (
        <span className="rn-badge-t" aria-hidden>
          <strong>{b.level}</strong>
          <small>Reputation Index</small>
        </span>
      ) : null}
    </span>
  );
}
