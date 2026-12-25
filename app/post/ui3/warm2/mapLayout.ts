/** Where everyone and everything sits on Warm paths' map (Map2.tsx). Pure: numbers in, places out. */
import { W2_MAP_COS, shortCo, type W2Map } from "@/lib/paths/warm2Core";

/**
 * The drawing: tall on a phone, wide on a computer so it fits one screen with its buttons. `co` and `me`: how far out the companies
 * and the people sit. `px`: how much of the drawing one pixel is at the smallest screen it is for (pictures and names keep their size).
 */
export interface Shape {
  W: number;
  H: number;
  co: [number, number];
  me: [number, number];
  px: [number, number];
  /** The companies down both sides instead of round an oval (bySides). */
  sides?: boolean;
}
export const TALL: Shape = { W: 340, H: 520, co: [134, 206], me: [74, 124], px: [1.12, 1.12] };
/** A phone's map with many people or companies: longer, with the companies down both sides, so every name has its own place. */
export const FULL: Shape = { W: 340, H: 620, co: [130, 0], me: [0, 0], px: [1.12, 1.12], sides: true };
export const WIDE: Shape = { W: 900, H: 440, co: [380, 162], me: [205, 86], px: [1.1, 1.1] };
/** The phone's drawing for this map: the oval holds five people and nine companies with their names apart, never more. */
export const phoneShape = (d: Pick<W2Map, "people" | "companies">): Shape => (d.people.length > 5 || d.companies.length > 9 ? FULL : TALL);
interface Spot {
  x: number;
  y: number;
}
/** Points at even steps around an oval, from the top: even by angle would crowd its long sides. */
function around(n: number, CX: number, CY: number, [rx, ry]: [number, number]): (Spot & { t: number })[] {
  const M = 720;
  const pts = Array.from({ length: M + 1 }, (_, k) => {
    const t = (k / M) * 2 * Math.PI - Math.PI / 2;
    return { t, x: CX + rx * Math.cos(t), y: CY + ry * Math.sin(t) };
  });
  const run = [0];
  for (let k = 1; k <= M; k++) run.push(run[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
  return Array.from({ length: n }, (_, k) => pts[run.findIndex((d) => d >= (k / n) * run[M])]);
}

/* ---------- how much room a picture and its name take (warm2.css .w2-map .w2-node) ---------- */

export interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}
/** A 12px letter, on the wide side. */
const LETTER = 6.9;
/** A name under its picture: how wide, and how many lines. A person's word is never cut; a company's wraps inside its place. */
export function nameSize(name: string, person: boolean): { w: number; lines: 1 | 2 } {
  const most = person ? 84 : 74;
  const w = name.length * LETTER;
  if (w <= most) return { w, lines: 1 };
  const word = Math.max(...name.split(/(?<=-)|\s+/).map((x) => x.length * LETTER));
  return { w: person ? word : Math.min(most, Math.max(word, w / 2)), lines: 2 };
}
/** What someone or something at a place covers. No name (a check's made-up people): an ordinary one. */
export function boxOf(s: Spot, name: string | undefined, person: boolean, sh: Shape): Box {
  // The picture with the ring round it.
  const pic = person ? 19 : 20;
  const n = name ? nameSize(name, person) : { w: person ? 40 : 60, lines: person ? (1 as const) : (2 as const) };
  const half = Math.max(pic, n.w / 2) * sh.px[0];
  return { l: s.x - half, r: s.x + half, t: s.y - pic * sh.px[1], b: s.y + (pic + 2 + n.lines * 15) * sh.px[1] };
}
export const hit = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/** How far a point is from the line between two others. */
function off(a: Spot, b: Spot, c: Spot): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y);
}
/** Someone's line from You would run behind someone else's face: the drawing would say one leads to the other. */
export const behind = (you: Spot, p: Spot, others: Spot[]) => others.some((o) => off(you, o, p) < FACE || off(you, p, o) < FACE);
const FACE = 21;

/**
 * Nobody sits on anybody: whoever would cover a company, You or someone already placed moves to the nearest free place, a little
 * toward the companies they open. Whoever is clear stays exactly where the drawing put them.
 */
function settle(at: Map<string, Spot>, who: { id: string; first?: string; isNew?: boolean }[], d: Pick<W2Map, "people" | "companies">, sh: Shape, you: Spot) {
  const middle: Box = { l: you.x - 29 * sh.px[0], r: you.x + 29 * sh.px[0], t: you.y - 29 * sh.px[1], b: you.y + 29 * sh.px[1] };
  const cos = d.companies.filter((c) => at.has(c.id)).map((c) => at.get(c.id)!);
  const taken: Box[] = [middle, ...d.companies.filter((c) => at.has(c.id)).map((c) => boxOf(at.get(c.id)!, c.name === null ? "Locked" : c.name && shortCo(c.name), false, sh))];
  const faces: Spot[] = [];
  const lines: [Spot, Spot][] = [];
  // The widest names first, while there is room for them; whoever shows only on a tap ("Show people to meet") last.
  const wide = (p: { first?: string }) => (p.first ? nameSize(p.first, true).w : 40);
  for (const p of [...who].sort((a, b) => Number(!!a.isNew) - Number(!!b.isNew) || wide(b) - wide(a))) {
    const s = at.get(p.id);
    if (!s) continue;
    const free = (q: Spot) => {
      const b = boxOf(q, p.first, true, sh);
      return b.l >= 0 && b.r <= sh.W && b.t >= 0 && b.b <= sh.H && !taken.some((x) => hit(b, x));
    };
    if (!free(s) || sh.sides) {
      const theirs = d.companies.filter((c) => c.via.includes(p.id) && at.has(c.id)).map((c) => at.get(c.id)!);
      const to = theirs.length ? middleOf(theirs) : s;
      // Lines that would mislead: one behind someone else's face, behind You, or behind a company it does not go to.
      const wrong = (q: Spot) =>
        !sh.sides
          ? 0
          : (behind(you, q, faces) || lines.some(([a, b]) => off(a, b, q) < FACE) ? 90 : 0) +
            theirs.reduce((n, c) => n + (off(q, c, you) < 31 ? 45 : 0) + (faces.some((f) => off(q, c, f) < FACE) ? 90 : 0) + (cos.some((o) => o !== c && off(q, c, o) < FACE) ? 30 : 0), 0);
      let best: Spot | null = null;
      let least = Infinity;
      if (free(s)) (best = s), (least = wrong(s));
      for (let y = 20; y < sh.H; y += 6)
        for (let x = 20; x < sh.W; x += 6) {
          const q = { x, y };
          const far = Math.hypot(x - s.x, y - s.y) + 0.2 * Math.hypot(x - to.x, y - to.y);
          if (far >= least || !free(q)) continue;
          const cost = far + wrong(q);
          if (cost < least) (best = q), (least = cost);
        }
      if (best) at.set(p.id, best);
    }
    const q = at.get(p.id)!;
    faces.push(q);
    lines.push(...d.companies.filter((c) => c.via.includes(p.id) && at.has(c.id)).map((c): [Spot, Spot] => [q, at.get(c.id)!]));
    taken.push(boxOf(q, p.first, true, sh));
  }
}
const middleOf = (xs: Spot[]): Spot => ({ x: xs.reduce((n, q) => n + q.x, 0) / xs.length, y: xs.reduce((n, q) => n + q.y, 0) / xs.length });

/** Each company sits by the first person who opens it, so lines stay short and seldom cross. */
function byHome(mine: W2Map["people"], companies: W2Map["companies"]) {
  const isMine = new Set(mine.map((p) => p.id));
  const home = (via: string[]) => mine.findIndex((p) => p.id === via.find((v) => isMine.has(v)));
  return companies.map((c) => ({ c, h: home(c.via) })).sort((a, b) => (a.h < 0 ? 99 : a.h) - (b.h < 0 ? 99 : b.h));
}

/**
 * A phone's full map: the companies down both sides, clockwise, and the people between them and You, each level with the companies
 * they open. Round an oval this full, names sat on each other at its corners and faces sat on You. A company nobody reaches yet
 * goes to the middle of the bottom or the top, out of everyone's way, unless the middle is needed for people.
 */
function bySides(d: Pick<W2Map, "people" | "companies">, sh: Shape) {
  const you = { x: sh.W / 2, y: sh.H / 2 - 8 };
  const mine = d.people.filter((p) => !p.isNew);
  const all = byHome(mine, d.companies);
  const cold = d.people.length > 8 ? [] : all.filter((x) => x.h < 0).slice(0, 2);
  const cos = all.filter((x) => !cold.includes(x));
  const top = 19 * sh.px[1];
  const foot = sh.H - 54 * sh.px[1];
  const right = Math.ceil(cos.length / 2);
  const row = (k: number, of: number) => (of < 2 ? you.y : top + (k / (of - 1)) * (foot - top));
  const at = new Map<string, Spot>(cos.map((x, k) => [x.c.id, k < right ? { x: you.x + sh.co[0], y: row(k, right) } : { x: you.x - sh.co[0], y: row(cos.length - 1 - k, cos.length - right) }]));
  cold.forEach((x, k) => at.set(x.c.id, { x: you.x, y: k ? top : foot }));
  const placed: W2Map["people"] = [];
  for (const p of [...mine, ...d.people.filter((x) => x.isNew)]) {
    const theirs = d.companies.filter((c) => c.via.includes(p.id) && at.has(c.id)).map((c) => at.get(c.id)!);
    if (!theirs.length) continue;
    const m = middleOf(theirs);
    // Companies on both sides: above or below You, so no line of theirs runs behind You.
    const both = Math.abs(m.x - you.x) < sh.co[0] / 2;
    // The lines from You fan out: whoever is level with You sits farther out than whoever is above or below.
    const out = 62 - 30 * Math.min(1, Math.abs(m.y - you.y) / (sh.H / 2));
    const clear = m.y < you.y - 20 ? Math.min(m.y, you.y - 96) : Math.max(m.y, you.y + 96);
    at.set(p.id, both ? { x: you.x, y: clear } : { x: you.x + Math.sign(m.x - you.x) * out, y: Math.min(m.y, foot) });
    placed.push(p);
  }
  settle(at, placed, d, sh, you);
  const people = placed.filter((p) => !p.isNew);
  return { sh, at, left: mine.length - people.length, people, fresh: placed.filter((p) => p.isNew), cos: [...cos, ...cold].map((x) => x.c) };
}

export function layout(d: Pick<W2Map, "people" | "companies">, sh: Shape = TALL) {
  if (sh.sides) return bySides(d, sh);
  const CX = sh.W / 2;
  const CY = sh.H / 2 - 8;
  const wide = sh.W > sh.H;
  const mine = d.people.filter((p) => !p.isNew);
  const fresh = d.people.filter((p) => p.isNew);
  const cos = byHome(mine, d.companies);
  // Someone who is only ever the second way in gets a place of their own, after the companies of whoever comes first there. Past
  // what the drawing holds they are counted (left), never dropped unsaid.
  const slots: ({ c: (typeof cos)[number]; p?: undefined } | { p: (typeof mine)[number]; c?: undefined })[] = cos.map((c) => ({ c }));
  let left = 0;
  mine.forEach((p, k) => {
    if (cos.some((x) => x.h === k)) return;
    const with1 = cos.find((x) => x.c.via.includes(p.id));
    if (!with1 || slots.length >= W2_MAP_COS) return void left++;
    slots.splice(slots.findLastIndex((x) => x.c?.h === with1.h) + 1, 0, { p });
  });
  const ring = around(Math.max(slots.length, 1), CX, CY, sh.co);
  const at = new Map<string, Spot>();
  // The second one sits out by the companies, in their own gap: the inner ring is for whoever comes first.
  slots.forEach((x, k) => (x.c ? at.set(x.c.c.id, ring[k]) : at.set(x.p.id, { x: CX + (ring[k].x - CX) * 0.92, y: CY + (ring[k].y - CY) * 0.92 })));
  const people = mine
    .map((p, k) => ({ p, ts: slots.flatMap((x, n) => (x.c?.h === k ? [n] : [])) }))
    .filter((x) => x.ts.length);
  people.forEach(({ p, ts }) => {
    // The oval's own step at the middle of their companies, a third of the way out.
    const o = ring[Math.floor((ts[0] + ts[ts.length - 1]) / 2)];
    const o2 = ring[Math.ceil((ts[0] + ts[ts.length - 1]) / 2)];
    // By the drawing's own proportions: on the wide one, straight across from their companies.
    const t = Math.atan2(((o.y + o2.y) / 2 - CY) / (wide ? sh.co[1] : 1), ((o.x + o2.x) / 2 - CX) / (wide ? sh.co[0] : 1));
    at.set(p.id, { x: CX + sh.me[0] * Math.cos(t), y: CY + sh.me[1] * Math.sin(t) });
  });
  fresh.forEach((p, k) => {
    const c = d.companies.find((x) => x.via.includes(p.id));
    const o = c && at.get(c.id);
    if (o) at.set(p.id, { x: CX + (o.x - CX) * 0.52 + (k % 2 ? 22 : -10), y: CY + (o.y - CY) * 0.62 });
  });
  const placed = [...people.map((x) => x.p), ...slots.flatMap((x) => (x.p ? [x.p] : []))];
  const met = fresh.filter((p) => at.has(p.id));
  settle(at, [...placed, ...met], d, sh, { x: CX, y: CY });
  return { sh, at, left, people: placed, fresh: met, cos: cos.map((x) => x.c) };
}
