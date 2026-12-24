/**
 * The names on the Warm Paths map of every company: which companies show theirs, and on which side of the mark each one
 * stands, so a name never covers another company, another name or a quadrant's title. The company picked always shows its
 * name, on the side that covers the least. Pure numbers, so scripts/test-warmpaths.mts checks it without a browser.
 */
export type NameSide = "right" | "left" | "under" | "over";
/** A company's place, in percent of the field: `x` from the left, `y` up from the bottom. */
export interface NameMark {
  id: string;
  x: number;
  y: number;
  /** The name as the map writes it. Left out: the company may not show one (locked away by a filter). */
  name?: string;
}
type Box = [left: number, top: number, right: number, bottom: number];

/** The field's height (warm.css .wp-field). */
export const FIELD_H = 540;
/** Half a mark with its ring, the gap to its name, and a name's height, in px. */
const MARK = 18;
const NAME_H = 22;
/** At most this many companies are named: the rest are read by tapping them, or in the list. */
export const NAMED = 6;

const hit = (a: Box, b: Box) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0;

export function mapNames(marks: readonly NameMark[], picked: string | null, width: number): Map<string, NameSide> {
  const at = (m: NameMark): [number, number] => [(m.x / 100) * width, FIELD_H - (m.y / 100) * FIELD_H];
  const faces = marks.map((m) => {
    const [x, y] = at(m);
    return { id: m.id, box: [x - MARK, y - MARK, x + MARK, y + MARK] as Box };
  });
  // The four titles in the corners (warm.css .wp-qlab): 40% of the field wide, up to four lines high.
  const wide = width * 0.4;
  const from = width * 0.11 + 8;
  const titles: Box[] = [
    [from, 8, from + wide, 104],
    [width - 8 - wide, 8, width - 8, 104],
    [from, FIELD_H - 104, from + wide, FIELD_H - 8],
    [width - 8 - wide, FIELD_H - 104, width - 8, FIELD_H - 8],
  ];
  const placed: Box[] = [];
  const out = new Map<string, NameSide>();
  const boxes = (m: NameMark, on: boolean): [NameSide, Box][] => {
    const [x, y] = at(m);
    const w = (m.name ?? "").length * 7.2 + (on ? 20 : 10);
    const h = on ? NAME_H + 2 : NAME_H;
    const near = MARK + (on ? 6 : 4);
    const sides: [NameSide, Box][] = [
      ["right", [x + near, y - h / 2, x + near + w, y + h / 2]],
      ["left", [x - near - w, y - h / 2, x - near, y + h / 2]],
      ["under", [x - w / 2, y + near, x + w / 2, y + near + h]],
      ["over", [x - w / 2, y - near - h, x + w / 2, y - near]],
    ];
    // Toward the middle first, so a name near an edge reads inward.
    return m.x > 62 ? [sides[1], sides[0], sides[2], sides[3]] : sides;
  };
  const cost = (id: string, b: Box) =>
    faces.filter((f) => f.id !== id && hit(b, f.box)).length * 10 +
    placed.filter((p) => hit(b, p)).length * 10 +
    titles.filter((t) => hit(b, t)).length * 5 +
    (b[0] < 0 || b[2] > width || b[1] < 0 || b[3] > FIELD_H ? 20 : 0);
  const first = marks.find((m) => m.id === picked && m.name);
  if (first) {
    const best = boxes(first, true).map(([side, b]) => ({ side, b, c: cost(first.id, b) })).sort((a, z) => a.c - z.c)[0];
    out.set(first.id, best.side);
    placed.push(best.b);
  }
  for (const m of marks) {
    if (out.size >= NAMED) break;
    if (!m.name || out.has(m.id)) continue;
    const free = boxes(m, false).find(([, b]) => cost(m.id, b) === 0);
    if (!free) continue;
    out.set(m.id, free[0]);
    placed.push(free[1]);
  }
  return out;
}
