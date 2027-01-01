/**
 * The names on the Warm Paths map of every company: which companies show theirs, and where each one stands beside its mark,
 * so a name never covers another company, another name or a quadrant's title, and never leaves the map. The company picked
 * always shows its name, where it covers the least. Pure numbers, so scripts/test-warmpaths.mts checks it without a browser.
 */
export type NameSide = "right" | "left" | "under" | "over";
/** Where a name stands. Under or over its mark it may lean: `dx` is how far it moves sideways from the middle, in px. */
export interface NameSpot {
  side: NameSide;
  dx: number;
}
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

export function mapNames(marks: readonly NameMark[], picked: string | null, width: number): Map<string, NameSpot> {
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
  const out = new Map<string, NameSpot>();
  const spots = (m: NameMark, on: boolean): { at: NameSpot; box: Box }[] => {
    const [x, y] = at(m);
    const w = (m.name ?? "").length * 7.2 + (on ? 20 : 10);
    const h = on ? NAME_H + 2 : NAME_H;
    const near = MARK + (on ? 6 : 4);
    const right = { at: { side: "right", dx: 0 }, box: [x + near, y - h / 2, x + near + w, y + h / 2] } as { at: NameSpot; box: Box };
    const left = { at: { side: "left", dx: 0 }, box: [x - near - w, y - h / 2, x - near, y + h / 2] } as { at: NameSpot; box: Box };
    // Under or over: in the middle, then leaning in from the nearer edge, then the other way. Never past the map's edge.
    const lean = Math.max(0, w / 2 - MARK) * (x > width / 2 ? -1 : 1);
    const flat = [0, lean, -lean].map((d) => Math.max(4, Math.min(width - 4 - w, x - w / 2 + d)));
    const row = (side: NameSide, top: number) => flat.map((from) => ({ at: { side, dx: Math.round(from + w / 2 - x) }, box: [from, top, from + w, top + h] as Box }));
    // Toward the middle first, so a name near an edge reads inward.
    return [...(m.x > 62 ? [left, right] : [right, left]), ...row("under", y + near), ...row("over", y - near - h)];
  };
  const cost = (id: string, b: Box) =>
    faces.filter((f) => f.id !== id && hit(b, f.box)).length * 10 +
    placed.filter((p) => hit(b, p)).length * 10 +
    titles.filter((t) => hit(b, t)).length * 5 +
    (b[0] < 0 || b[2] > width || b[1] < 0 || b[3] > FIELD_H ? 1000 : 0);
  const first = marks.find((m) => m.id === picked && m.name);
  if (first) {
    const best = spots(first, true).map((s) => ({ ...s, c: cost(first.id, s.box) })).sort((a, z) => a.c - z.c)[0];
    out.set(first.id, best.at);
    placed.push(best.box);
  }
  for (const m of marks) {
    if (out.size >= NAMED) break;
    if (!m.name || out.has(m.id)) continue;
    const free = spots(m, false).find((s) => cost(m.id, s.box) === 0);
    if (!free) continue;
    out.set(m.id, free.at);
    placed.push(free.box);
  }
  return out;
}

/** On the line along the bottom, a word gives way to the picked company's own ("Warm intro") where the two would touch. */
export const givesWay = (at: number, words: string, pill: { at: number; words: string } | null, width: number): boolean =>
  !!pill && (Math.abs(pill.at - at) / 100) * width < (words.length * 6.4 + pill.words.length * 6.8 + 16) / 2 + 4;
