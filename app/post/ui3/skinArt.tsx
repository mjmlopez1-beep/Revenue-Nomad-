/**
 * The new design's pictures in the "A familiar way in" brand (RN_SKIN): thin line drawings in the
 * terraced-garden vocabulary of the brand's illustration (Figma component Illustration/Garden and the
 * BG27 applications frame): stacked terraces with arches, a dome, cypresses, gateways, stairs, with a
 * gold path for what Merlin found and lime only for the "you" dot. Ink lines on the paper ground
 * (product), so each picture follows the page's tokens. No people: where there are people, they are
 * dots on the path.
 *
 * Art (illustrations.tsx) and WArt (work/art.tsx) draw these in place of the Fractions scenes while
 * SkinArtCtx is on (TradingPost: the new design with Me.skin). Off, they draw exactly what they did.
 * Same names and the same viewBoxes as the scenes they replace, so every layout holds.
 */
import * as React from "react";

/*
 * The switch travels by context. The Fractions kit is also drawn by server components (the 404 page),
 * where React has no context: there the brand is never on, and these read as off.
 */
type Ctx = React.Context<boolean>;
const R = React as unknown as { createContext?: (v: boolean) => Ctx; useContext?: (c: Ctx) => boolean };
/**
 * Off until the owner picks the new pieces page by page (owner, 2026-12-01): the skinned app keeps the
 * previous Fractions art meanwhile. Turning this on draws the brand art wherever SkinArtCtx is on.
 */
export const SKIN_NEW_ART = false;
const ctx: Ctx | null = R.createContext ? R.createContext(false) : null;
/** On while the brand is on for this member in the new design (TradingPost provides it, in the browser). */
export const SkinArtCtx = ctx as Ctx;
export const useSkinArt = (): boolean => {
  const use = R.useContext;
  return ctx !== null && use !== undefined ? use(ctx) : false;
};

const n = (v: number) => String(Math.round(v * 10) / 10);
const INK = 'stroke="var(--m-ink, #0B1D18)" stroke-opacity=".62"';
const FAINT = 'stroke="var(--m-ink, #0B1D18)" stroke-opacity=".28"';
const PAPER = 'fill="var(--m-bg, #FBF9F4)"';
const GOLD = "#F2B63A";
const LIME = "#C9F24D";

const svg = (vw: number, vh: number, inner: string, fit: string) =>
  `<svg class="mi mi-skin" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="${fit}" aria-hidden="true" focusable="false" fill="none" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

/** One terrace: its wall (front half), its top ellipse and rim, and arches along the front. */
function terrace(cx: number, top: number, rx: number, h: number, arches: number): string {
  const ry = rx * 0.26;
  const wall = `<path ${PAPER} ${INK} d="M${n(cx - rx)} ${n(top)}L${n(cx - rx)} ${n(top + h)}A${n(rx)} ${n(ry)} 0 0 0 ${n(cx + rx)} ${n(top + h)}L${n(cx + rx)} ${n(top)}Z"/>`;
  const lid = `<ellipse ${PAPER} ${INK} cx="${n(cx)}" cy="${n(top)}" rx="${n(rx)}" ry="${n(ry)}"/>`;
  const rim = `<ellipse ${FAINT} cx="${n(cx)}" cy="${n(top)}" rx="${n(rx - 7)}" ry="${n(ry - 2.2)}"/>`;
  let a = "";
  for (let k = 1; k <= arches; k++) {
    const th = Math.PI * (k / (arches + 1));
    const x = cx - rx * Math.cos(th);
    const yb = top + h + ry * Math.sin(th);
    const w = Math.max(2.5, (rx / arches) * 0.32 * Math.sin(th));
    const ah = h * 0.62;
    a += `<path ${INK} d="M${n(x - w)} ${n(yb - 2)}L${n(x - w)} ${n(yb - ah + w)}A${n(w)} ${n(w)} 0 0 1 ${n(x + w)} ${n(yb - ah + w)}L${n(x + w)} ${n(yb - 2)}"/>`;
  }
  return wall + a + lid + rim;
}
/** Terraces stacked from the ground up, each narrower. */
function tower(cx: number, base: number, radii: number[], h: number, dome = true): string {
  let out = "";
  radii.forEach((rx, i) => {
    out += terrace(cx, base - h * (i + 1), rx, h, Math.max(3, Math.round(rx / 16)));
  });
  if (dome) {
    const top = base - h * radii.length, r = Math.max(10, radii[radii.length - 1] * 0.42);
    out += `<path ${PAPER} ${INK} d="M${n(cx - r)} ${n(top)}A${n(r)} ${n(r * 0.95)} 0 0 1 ${n(cx + r)} ${n(top)}Z"/><path ${FAINT} d="M${n(cx)} ${n(top - r * 0.95)}L${n(cx)} ${n(top)}M${n(cx - r * 0.5)} ${n(top - r * 0.82)}Q${n(cx - r * 0.55)} ${n(top - r * 0.3)} ${n(cx - r * 0.45)} ${n(top)}M${n(cx + r * 0.5)} ${n(top - r * 0.82)}Q${n(cx + r * 0.55)} ${n(top - r * 0.3)} ${n(cx + r * 0.45)} ${n(top)}"/><path ${INK} d="M${n(cx)} ${n(top - r * 0.95)}L${n(cx)} ${n(top - r * 0.95 - 10)}"/>`;
  }
  return out;
}
const cypress = (x: number, y: number, hh: number) =>
  `<path ${PAPER} ${INK} d="M${n(x)} ${n(y)}C${n(x - hh * 0.16)} ${n(y - hh * 0.35)} ${n(x - hh * 0.1)} ${n(y - hh * 0.85)} ${n(x)} ${n(y - hh)}C${n(x + hh * 0.1)} ${n(y - hh * 0.85)} ${n(x + hh * 0.16)} ${n(y - hh * 0.35)} ${n(x)} ${n(y)}Z"/>`;
const shrub = (x: number, y: number, r: number) => `<path ${PAPER} ${INK} d="M${n(x - r)} ${n(y)}A${n(r * 0.6)} ${n(r * 0.6)} 0 0 1 ${n(x)} ${n(y - r * 0.2)}A${n(r * 0.6)} ${n(r * 0.6)} 0 0 1 ${n(x + r)} ${n(y)}"/>`;
const gate = (x: number, base: number, w: number, hh: number) => {
  const r = w / 2, ir = r * 0.62;
  return `<path ${PAPER} ${INK} d="M${n(x - r)} ${n(base)}L${n(x - r)} ${n(base - hh + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(base - hh + r)}L${n(x + r)} ${n(base)}"/><path ${INK} d="M${n(x - ir)} ${n(base)}L${n(x - ir)} ${n(base - hh * 0.78 + ir)}A${n(ir)} ${n(ir)} 0 0 1 ${n(x + ir)} ${n(base - hh * 0.78 + ir)}L${n(x + ir)} ${n(base)}"/>`;
};
const ground = (x0: number, x1: number, y: number) => `<path ${FAINT} d="M${n(x0)} ${n(y)}L${n(x1)} ${n(y)}"/>`;
/** The gold path (what Merlin found), through these points, softly rounded. */
const path = (pts: [number, number][], w = 3) => {
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    d += `Q${n(x0)} ${n((y0 + y1) / 2)} ${n((x0 + x1) / 2)} ${n((y0 + y1) / 2)}T${n(x1)} ${n(y1)}`;
  }
  return `<path stroke="${GOLD}" stroke-width="${w}" d="${d}"/>`;
};
/** You: the one lime dot. */
const you = (x: number, y: number) => `<circle cx="${n(x)}" cy="${n(y)}" r="5" fill="${LIME}" stroke="#0B1D18" stroke-width="1.2"/>`;
/** A point Merlin found (gold), or someone on the path (an ink dot). */
const node = (x: number, y: number, gold = false) => `<circle cx="${n(x)}" cy="${n(y)}" r="${gold ? 4.5 : 3.5}" fill="${gold ? GOLD : "var(--m-bg, #FBF9F4)"}" ${gold ? "" : INK}/>`;
const dash = (x0: number, y0: number, x1: number, y1: number) => `<path ${FAINT} stroke-dasharray="3 5" d="M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}"/>`;
const stairs = (x: number, y: number, k: number, step = 8) => {
  let d = "";
  for (let i = 0; i < k; i++) d += `M${n(x + i * step)} ${n(y - i * step * 0.7)}L${n(x + i * step + step)} ${n(y - i * step * 0.7)}L${n(x + i * step + step)} ${n(y - (i + 1) * step * 0.7)}`;
  return `<path ${INK} d="${d}"/>`;
};
const ring = (cx: number, cy: number, r: number, color = GOLD, w = 1.5) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" stroke="${color}" stroke-width="${w}"/>`;

const T = "xMaxYMax meet";
const C = "xMidYMax meet";

const SCENES: Record<string, () => string> = {
  /* title bands, 640 by 240, weighted right */
  titleHome: () => svg(640, 240, ground(300, 640, 236) + cypress(372, 236, 70) + cypress(386, 236, 52) + tower(500, 236, [118, 92, 66], 34) + path([[350, 238], [420, 214], [470, 196], [530, 172], [500, 140], [520, 120]]) + you(350, 236) + node(520, 120, true) + shrub(610, 236, 20), T),
  titleBall: () => svg(640, 240, ground(300, 640, 236) + tower(500, 236, [110, 84], 34, false) + `<circle ${PAPER} ${INK} cx="500" cy="124" r="40"/>` + ring(500, 124, 40) + `<path ${FAINT} d="M466 112Q500 96 534 112M462 130Q500 146 538 130"/>` + node(486, 112, true) + node(516, 130, true) + node(500, 104, true) + path([[380, 238], [440, 214], [490, 200], [500, 170]]) + you(380, 236) + cypress(600, 236, 60), T),
  titleSpy: () => svg(640, 240, ground(280, 640, 236) + tower(380, 236, [56, 40], 28) + tower(480, 236, [72, 54, 38], 30) + tower(590, 236, [50, 36], 26) + node(480, 120, true) + ring(480, 120, 12) + dash(380, 160, 480, 120) + dash(590, 168, 480, 120) + cypress(320, 236, 46), T),
  titleWalk: () => svg(640, 240, ground(300, 640, 236) + tower(420, 236, [76, 56], 32) + tower(560, 236, [76, 56], 32) + dash(420, 150, 560, 150) + node(420, 150, true) + node(560, 150, true) + cypress(340, 236, 50) + cypress(630, 236, 44), T),
  titleCamp: () => svg(640, 240, ground(300, 640, 236) + tower(500, 236, [120, 92, 64], 32) + [[430, 186], [560, 176], [470, 150], [540, 120]].map(([x, y]) => dash(360, 234, x, y) + node(x, y)).join("") + node(500, 112, true) + you(360, 234) + cypress(620, 236, 56), T),
  titleSign: () => svg(640, 240, ground(300, 640, 236) + tower(540, 236, [86, 64], 32) + gate(410, 236, 54, 96) + path([[330, 238], [380, 232], [410, 226], [460, 210], [520, 186], [540, 160]]) + you(330, 236) + node(540, 160, true) + cypress(460, 236, 54), T),
  titleKeep: () => svg(640, 240, ground(300, 640, 236) + tower(500, 236, [100, 74, 50], 34) + gate(380, 236, 46, 82) + cypress(610, 236, 60), T),
  titleSit: () => svg(640, 240, ground(300, 640, 236) + tower(520, 236, [96, 70], 34) + shrub(400, 236, 26) + cypress(440, 236, 60) + node(520, 160, true), T),
  /* cards and panels */
  doorway: () => svg(320, 200, ground(40, 300, 196) + gate(170, 196, 110, 170) + path([[170, 198], [170, 160], [176, 120]], 4) + you(170, 194) + cypress(70, 196, 66) + cypress(270, 196, 58), C),
  summit: () => svg(320, 200, ground(40, 300, 196) + tower(170, 196, [108, 82, 58, 36], 30) + path([[60, 198], [110, 184], [150, 160], [190, 130], [170, 100], [170, 70]]) + node(170, 70, true) + you(60, 196), C),
  arches: () => svg(320, 200, ground(20, 300, 196) + [70, 130, 190, 250].map((x) => gate(x, 196, 46, 110)).join("") + `<path ${INK} d="M40 86L280 86"/>` + node(190, 160, true), C),
  harbor: () => svg(360, 220, terrace(190, 120, 150, 46, 7) + `<path ${FAINT} d="M30 196Q60 188 90 196T150 196T210 196T270 196T330 196M50 212Q80 204 110 212T170 212T230 212T290 212"/>` + cypress(110, 120, 50) + node(250, 110, true), C),
  signpost: () => svg(240, 280, ground(10, 230, 276) + gate(70, 230, 48, 96) + gate(170, 200, 48, 96) + path([[120, 280], [120, 254], [86, 236], [72, 230]]) + `<path stroke="${GOLD}" stroke-width="3" stroke-dasharray="1 7" d="M120 254Q150 230 168 204"/>` + you(120, 274) + node(72, 228, true), C),
  bridgeCamps: () => svg(240, 280, ground(0, 240, 276) + tower(50, 276, [44, 30], 30, false) + tower(190, 276, [44, 30], 30, false) + `<path ${PAPER} ${INK} d="M70 190L170 190L170 200Q120 170 70 200Z"/>` + path([[60, 190], [120, 186], [180, 190]]) + you(60, 188) + node(180, 188, true), C),
  trailhead: () => svg(320, 200, ground(20, 300, 196) + gate(220, 196, 70, 120) + stairs(120, 194, 5, 12) + path([[40, 198], [100, 194], [160, 170], [220, 150]]) + you(40, 196) + cypress(280, 196, 64), C),
  navLand: () => svg(240, 300, "", "xMidYMax slice"),
  /* the work pages' bands (work/art.tsx), 640 by 240 */
  pipeline: () => svg(640, 240, ground(300, 640, 236) + stairs(360, 232, 9, 20) + tower(580, 236, [56, 40], 30) + `<path ${INK} d="M580 160L580 120"/><path fill="${GOLD}" stroke="none" d="M580 120L604 128L580 136Z"/>` + path([[340, 238], [400, 222], [460, 194], [520, 168], [570, 150]]) + you(340, 236), T),
  proposals: () => svg(640, 240, ground(320, 640, 236) + gate(500, 236, 150, 210) + `<rect ${PAPER} ${INK} x="458" y="96" width="84" height="110" rx="4"/><path ${FAINT} d="M472 120L528 120M472 136L528 136M472 152L512 152"/><path stroke="${GOLD}" stroke-width="3" d="M472 182L500 182"/>` + cypress(380, 236, 60) + cypress(620, 236, 50), T),
  contracts: () => svg(640, 240, ground(300, 640, 236) + tower(380, 236, [54, 38], 32, false) + tower(600, 236, [54, 38], 32, false) + `<path ${PAPER} ${INK} d="M410 172L570 172L570 186Q490 140 410 186Z"/>` + path([[400, 170], [490, 162], [580, 170]]) + node(470, 164) + node(510, 164) + node(490, 160, true), T),
  evidence: () => svg(640, 240, ground(320, 640, 236) + tower(510, 236, [96, 78, 60, 42], 28, false) + [470, 500, 530, 550].map((x, i) => node(x, 200 - i * 28, i === 3)).join("") + cypress(400, 236, 56), T),
  community: () => svg(640, 240, ground(300, 640, 236) + terrace(500, 196, 120, 40, 7) + [[420, 186], [450, 172], [500, 168], [550, 172], [580, 186]].map(([x, y]) => node(x, y) + dash(500, 186, x, y)).join("") + node(500, 186, true) + cypress(360, 236, 56) + cypress(624, 236, 50), T),
};

/**
 * The same drawings for the Fractions kit's pictures (app/ui/fractions/art.tsx) when they show inside
 * the new design with the brand on: the inner markup and its viewBox, for Fx. Spots (empty states),
 * scenes, header strips, the win, props. People (the Nomad) are not drawn: the kit leaves them out.
 */
const FX: Record<string, () => { box: string; html: string }> = {
  spot: () => ({ box: "0 0 160 160", html: ground(10, 150, 150) + tower(80, 150, [52, 38], 26) + path([[22, 152], [50, 140], [70, 118], [80, 96]]) + you(22, 150) + node(80, 96, true) + cypress(136, 150, 40) }),
  scene: () => ({ box: "0 0 960 540", html: ground(80, 960, 520) + cypress(300, 520, 150) + cypress(330, 520, 110) + tower(620, 520, [250, 196, 144, 96], 70) + path([[200, 524], [360, 494], [480, 460], [600, 420], [700, 380], [640, 320], [620, 240]], 4) + you(200, 520) + node(620, 240, true) + shrub(880, 520, 40) }),
  strip: () => ({ box: "0 0 480 160", html: ground(120, 480, 156) + tower(380, 156, [70, 52, 36], 26) + gate(230, 156, 40, 70) + path([[150, 158], [230, 150], [320, 136], [380, 104]]) + you(150, 156) + node(380, 104, true) + cypress(460, 156, 44) }),
  won: () => ({ box: "0 0 360 200", html: ground(20, 340, 196) + tower(220, 196, [100, 76, 52], 32) + path([[40, 198], [110, 186], [170, 166], [230, 140], [220, 100]]) + you(40, 196) + `<circle cx="220" cy="96" r="7" fill="${GOLD}"/>` + ring(220, 96, 14) + cypress(330, 196, 54) }),
  prop: () => ({ box: "0 0 120 120", html: ground(6, 114, 114) + gate(60, 114, 56, 92) + path([[60, 116], [60, 88]], 3) + node(60, 86, true) }),
};
/** The brand's drawing for a Fractions picture of this kind, as Fx's inner markup and viewBox. */
export function skinFx(kind: "spot" | "scene" | "strip" | "won" | "prop"): { box: string; html: string } {
  return FX[kind]();
}

/** The brand's drawing for this name, or null when there is none (the old one is kept). */
export function skinArt(name: string): string | null {
  const f = SCENES[name];
  return f ? f() : null;
}
/** Every name drawn here (scripts/test-skin.mts). */
export const SKIN_ART_NAMES = Object.keys(SCENES);
