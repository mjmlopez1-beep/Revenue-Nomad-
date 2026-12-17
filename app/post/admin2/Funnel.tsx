/**
 * The admin portal's funnel (owner, Dec 17, 2026: the smooth gradient funnel of the approved mockups): three steps, each
 * with its count and its share of the first, over one smooth shape whose height at each step is that step's share.
 * One component for every funnel the portal shows: Overview, Revenue, Network's invite loop and the test accounts'.
 * With nothing in the first step it draws no shape, only "No data yet": a funnel of zeros says nothing.
 */
import { useId } from "react";

export interface FunnelStep {
  label: string;
  n: number;
}

const W = 358;
const H = 110;
const TOP = 8;
/** The lowest a step with members in it is drawn, so a small one still shows. */
const MIN = 6;

export const pctOf = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

/** The shape's top edge (y) for a step: its share of the first step's height. */
export const stepY = (n: number, first: number) => (first > 0 ? H - Math.max(n > 0 ? MIN : 2, ((H - TOP) * Math.min(n, first)) / first) : H - 2);

/** The y of a cubic from (x0,a) to (x1,b) with flat ends, at x. */
function curveY(x0: number, x1: number, a: number, b: number, x: number): number {
  const p = [x0, x0 + (x1 - x0) * 0.45, x0 + (x1 - x0) * 0.6, x1];
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2;
    const u = 1 - t;
    const xt = u * u * u * p[0] + 3 * u * u * t * p[1] + 3 * u * t * t * p[2] + t * t * t * p[3];
    if (xt < x) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * a + 3 * u * t * t * b + t * t * t * b;
}

/** The path: flat at each step, a smooth fall between them (the mockup's shape, scaled to the numbers). */
export function funnelPath(steps: FunnelStep[]): { d: string; marks: { x: number; y: number }[] } {
  const first = steps[0]?.n ?? 0;
  const [y0, y1, y2] = [0, 1, 2].map((i) => stepY(steps[i]?.n ?? 0, first));
  const r = (v: number) => Math.round(v * 10) / 10;
  const d = `M0 ${r(y0)} H40 C85 ${r(y0)} 100 ${r(y1)} 140 ${r(y1)} H175 C215 ${r(y1)} 225 ${r(y2)} 270 ${r(y2)} H${W} V${H} H0 Z`;
  return { d, marks: [{ x: 119, y: r(curveY(40, 140, y0, y1, 119)) }, { x: 239, y: r(curveY(175, 270, y1, y2, 239)) }] };
}

export function Funnel({ steps, label, foot }: { steps: FunnelStep[]; label: string; foot?: string | null }) {
  const id = `apf${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const first = steps[0]?.n ?? 0;
  const { d, marks } = funnelPath(steps);
  const aria = `${label}: ${steps.map((s) => `${s.n.toLocaleString("en-US")} ${s.label.toLowerCase()}`).join(", ")}`;
  return (
    <div className="ap-funnel" data-funnel>
      <div className="ap-funnel-steps">
        {steps.map((s, i) => (
          <div key={s.label} className="ap-funnel-step">
            <span className="ap-funnel-label">{s.label}</span>
            <span>
              <b className="ap-funnel-n">{s.n.toLocaleString("en-US")}</b> <span className="ap-sub">{i === 0 ? (first ? "100%" : "–") : pctOf(s.n, first)}</span>
            </span>
          </div>
        ))}
      </div>
      {first > 0 ? (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={aria} className="ap-funnel-svg" data-funnel-svg>
          <defs>
            <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#0a4f3c" />
              <stop offset=".55" stopColor="#17a673" />
              <stop offset="1" stopColor="#b9ea6a" />
            </linearGradient>
          </defs>
          <path d={d} fill={`url(#${id})`} />
          {marks.map((m) => (
            <line key={m.x} x1={m.x} y1={m.y} x2={m.x} y2={H} stroke="#fff" strokeWidth="1.5" strokeDasharray="3 4" />
          ))}
        </svg>
      ) : (
        <p className="ap-sub ap-empty" data-funnel-empty>
          No data yet
        </p>
      )}
      {foot && first > 0 ? <p className="ap-sub ap-funnel-foot">{foot}</p> : null}
    </div>
  );
}
