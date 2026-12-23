/** Where everyone and everything sits on Warm paths' map (Map2.tsx). Pure: numbers in, places out. */
import { W2_MAP_COS, type W2Map } from "@/lib/paths/warm2Core";

/** The drawing: tall on a phone, wide on a computer so it fits one screen with its buttons. `co` and `me`: how far out the companies and the people sit. */
interface Shape {
  W: number;
  H: number;
  co: [number, number];
  me: [number, number];
}
export const TALL: Shape = { W: 340, H: 520, co: [134, 206], me: [74, 124] };
export const WIDE: Shape = { W: 900, H: 440, co: [380, 162], me: [205, 86] };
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

export function layout(d: Pick<W2Map, "people" | "companies">, sh: Shape = TALL) {
  const CX = sh.W / 2;
  const CY = sh.H / 2 - 8;
  const wide = sh.W > sh.H;
  const mine = d.people.filter((p) => !p.isNew);
  const fresh = d.people.filter((p) => p.isNew);
  const isMine = new Set(mine.map((p) => p.id));
  // Each company sits by the first person who opens it, so lines stay short and seldom cross.
  const home = (via: string[]) => mine.findIndex((p) => p.id === via.find((v) => isMine.has(v)));
  const cos = d.companies.map((c) => ({ c, h: home(c.via) })).sort((a, b) => (a.h < 0 ? 99 : a.h) - (b.h < 0 ? 99 : b.h));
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
  people.forEach(({ p, ts }, k) => {
    const near = !wide && people.length > 5 && k % 2 ? 0.66 : 1;
    // The oval's own step at the middle of their companies, a third of the way out.
    const o = ring[Math.floor((ts[0] + ts[ts.length - 1]) / 2)];
    const o2 = ring[Math.ceil((ts[0] + ts[ts.length - 1]) / 2)];
    // By the drawing's own proportions: on the wide one, straight across from their companies.
    const t = Math.atan2(((o.y + o2.y) / 2 - CY) / (wide ? sh.co[1] : 1), ((o.x + o2.x) / 2 - CX) / (wide ? sh.co[0] : 1));
    at.set(p.id, { x: CX + sh.me[0] * near * Math.cos(t), y: CY + (near < 1 ? 78 : sh.me[1]) * Math.sin(t) });
  });
  fresh.forEach((p, k) => {
    const c = d.companies.find((x) => x.via.includes(p.id));
    const o = c && at.get(c.id);
    if (o) at.set(p.id, { x: CX + (o.x - CX) * 0.52 + (k % 2 ? 22 : -10), y: CY + (o.y - CY) * 0.62 });
  });
  return { at, left, people: [...people.map((x) => x.p), ...slots.flatMap((x) => (x.p ? [x.p] : []))], fresh: fresh.filter((p) => at.has(p.id)), cos: cos.map((x) => x.c) };
}
