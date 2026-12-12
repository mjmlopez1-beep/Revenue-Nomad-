/**
 * The Advanced canvas's view (pan and zoom), as numbers: pure, so scripts/test-wf3.mts checks it.
 * A view is where the world's origin sits in the canvas (x, y, in screen pixels) and its scale (k).
 */
export interface View {
  x: number;
  y: number;
  k: number;
}
export const ZOOM = { min: 0.3, max: 1.6, step: 1.2 } as const;
export const clampK = (k: number) => Math.max(ZOOM.min, Math.min(ZOOM.max, k));

/** Zoom to scale k keeping the world point under (cx, cy) (canvas pixels) where it is. */
export function zoomAt(v: View, k: number, cx: number, cy: number): View {
  const nk = clampK(k);
  const wx = (cx - v.x) / v.k;
  const wy = (cy - v.y) / v.k;
  return { k: nk, x: cx - wx * nk, y: cy - wy * nk };
}

/** The view that shows every box (world coordinates) inside a canvas of w by h, centered, never larger than life. */
export function fitView(boxes: { x: number; y: number; w: number; h: number }[], w: number, h: number, pad = 48): View {
  if (!boxes.length || w <= 0 || h <= 0) return { x: pad, y: pad, k: 1 };
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const k = clampK(Math.min(1, (w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0)));
  return { k, x: (w - (x1 - x0) * k) / 2 - x0 * k, y: (h - (y1 - y0) * k) / 2 - y0 * k };
}

/** A screen distance as a world distance at this scale, snapped to whole pixels (positions are saved as integers). */
export const toWorld = (d: number, k: number) => Math.round(d / k);

/**
 * The view a canvas opens with: the whole workflow when it fits at a readable size, else its start
 * (the trigger at the top, centered) at a readable size. Fit to screen is one tap away.
 */
export const READABLE = 0.7;
export function startView(boxes: { x: number; y: number; w: number; h: number }[], w: number, h: number, pad = 48): View {
  const all = fitView(boxes, w, h, pad);
  if (all.k >= READABLE || !boxes.length) return all;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const top = boxes.reduce((a, b) => (b.y < a.y ? b : a));
  const k = clampK(Math.max(READABLE, Math.min(1, (w - pad * 2) / Math.max(1, x1 - x0))));
  return { k, x: w / 2 - (top.x + top.w / 2) * k, y: pad - top.y * k };
}
