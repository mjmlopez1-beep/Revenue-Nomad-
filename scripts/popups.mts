/**
 * Where a pop-up sits on the screen, for scripts/test-popups.mts: a window that opens over the page and dims it is in the
 * middle of the whole screen, across and up and down; taller than the screen, it keeps 16 px above and below and scrolls inside.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const SIZES: [number, number][] = [[1440, 900], [2000, 1125], [1440, 600]];
/** How far the middle may be off, and the room above and below a tall one, in px. */
export const OFF = 2;
export const ROOM = 16;

export interface Seen {
  /** The window's own classes: what tells one kind from another. */
  cls: string;
  label: string;
  /** Its page behind is dimmed. */
  dim: boolean;
  /** The window's middle less the screen's, across and down. */
  dx: number;
  dy: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  w: number;
  h: number;
  /** Nothing of the page is drawn over it. */
  front: boolean;
  /** A box around it that would hold it instead of the screen (moved, scaled, blurred, a container). */
  held: string | null;
}

/** In the page: the dialogs open now. The last is the one on top. `skip`: marks already seen. */
export const LOOK = `(() => {
  const W = innerWidth, H = innerHeight;
  const cls = (e) => (typeof e.className === "string" ? e.className : "").trim().split(/\\s+/).slice(0, 3).join(".");
  const shown = (e) => { const s = getComputedStyle(e); return e.getClientRects().length > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const full = (e) => { const r = e.getBoundingClientRect(); return r.left <= 1 && r.top <= 1 && r.right >= W - 1 && r.bottom >= H - 1; };
  const clear = (e) => { const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(e).backgroundColor); const p = m ? m[1].split(/[ ,\\/]+/).map(Number) : [0, 0, 0, 0]; return p.length > 3 ? p[3] : 1; };
  const out = [];
  for (let d of document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')) {
    // A dialog with no box of its own (display: contents): the window is what it holds.
    if (getComputedStyle(d).display === "contents" && d.firstElementChild) d = d.firstElementChild;
    if (!shown(d)) continue;
    // A dialog that covers the screen with a see-through color is the shade itself: the window is the box in it.
    let win = d, shade = null;
    if (full(d) && clear(d) > 0 && clear(d) < 1) { shade = d; win = [...d.children].filter(shown).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0] || d; }
    for (let p = win.parentElement; p && !shade; p = p.parentElement) if (getComputedStyle(p).position === "fixed" && full(p) && clear(p) > 0 && clear(p) < 1) shade = p;
    if (!shade) for (const s of win.parentElement ? win.parentElement.children : []) if (s !== win && shown(s) && getComputedStyle(s).position === "fixed" && full(s) && clear(s) > 0 && clear(s) < 1) shade = s;
    let held = null;
    for (let p = (shade || win).parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.transform !== "none" || s.filter !== "none" || s.perspective !== "none" || s.translate !== "none" || s.scale !== "none" || (s.backdropFilter && s.backdropFilter !== "none") || /paint|layout|strict|content/.test(s.contain) || (s.containerType && s.containerType !== "normal") || /transform|filter|perspective/.test(s.willChange)) { held = cls(p) || p.tagName; break; }
    }
    const r = win.getBoundingClientRect();
    const spots = [[r.left + r.width / 2, Math.max(r.top, 0) + 6], [r.left + r.width / 2, Math.min(r.bottom, H) - 6], [Math.max(r.left, 0) + 14, r.top + r.height / 2]];
    const front = spots.every(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && (win.contains(e) || e === win); });
    if (!d.dataset.pop) d.dataset.pop = String((window.__pop = (window.__pop || 0) + 1));
    if (win !== d) win.dataset.popWin = d.dataset.pop; else d.dataset.popWin = d.dataset.pop;
    const by = d.getAttribute("aria-labelledby");
    const label = (d.getAttribute("aria-label") || (by && (document.getElementById(by.split(" ")[0]) || {}).innerText) || (d.querySelector("h1,h2,h3") || {}).innerText || "").trim().replace(/\\s+/g, " ").slice(0, 60);
    out.push({ mark: d.dataset.pop, cls: cls(win), role: d.getAttribute("role") || "dialog", label, dim: !!shade, shade: shade ? cls(shade) : "", dx: r.left + r.width / 2 - W / 2, dy: r.top + r.height / 2 - H / 2, top: r.top, bottom: H - r.bottom, left: r.left, right: W - r.right, w: r.width, h: r.height, front, held });
  }
  return out;
})()`;

/** In the page: a tall block put inside the window (or taken out again), where its own content goes. Says whether all of it can be scrolled to. */
export const GROW = (mark: string) => `(() => {
  const win = document.querySelector('[data-pop-win="${mark}"]');
  if (!win) return null;
  const rolls = (e) => /auto|scroll/.test(getComputedStyle(e).overflowY);
  // The outermost part that scrolls, and never one folded away.
  const roll = rolls(win) ? win : [...win.querySelectorAll("*")].filter((e) => rolls(e) && e.getClientRects().length && !e.closest("details:not([open])")).filter((e, _, all) => !all.some((o) => o !== e && o.contains(e))).sort((a, b) => b.offsetHeight * b.offsetWidth - a.offsetHeight * a.offsetWidth)[0] || null;
  const box = document.createElement("div");
  box.dataset.popTall = "1";
  box.style.cssText = "height:2400px;min-height:2400px;grid-column:1/-1;flex:none";
  (roll || win).appendChild(box);
  return !!roll;
})()`;
export const ROLLS = `(() => { const b = document.querySelector("[data-pop-tall]"); if (!b) return false; b.scrollIntoView({ block: "end" }); const r = b.getBoundingClientRect(); return r.bottom <= innerHeight + 1; })()`;
export const SHRINK = `document.querySelectorAll("[data-pop-tall]").forEach((e) => e.remove())`;

/** Its entry animation is over and it holds still. */
export async function still(p: any): Promise<void> {
  await p.evaluate(`Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => 0))), new Promise((r) => setTimeout(r, 700))]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`).catch(() => {});
}
export const look = async (p: any): Promise<(Seen & { mark: string; role: string; shade: string })[]> => (await still(p), p.evaluate(LOOK));

/** Why this window is not where it belongs, or nothing. */
export function wrong(s: Seen): string | null {
  const n = (x: number) => Math.round(x * 10) / 10;
  if (Math.abs(s.dx) > OFF) return `${n(s.dx)} px off across`;
  if (Math.abs(s.dy) > OFF) return `${n(s.dy)} px off up and down (${n(s.top)} above, ${n(s.bottom)} below)`;
  if (s.top < ROOM - 0.5 || s.bottom < ROOM - 0.5) return `${n(s.top)} px above and ${n(s.bottom)} below, not ${ROOM}`;
  if (!s.front) return "the page is drawn over it";
  return null;
}
