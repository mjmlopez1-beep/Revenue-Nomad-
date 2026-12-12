"use client";

/**
 * A company opened from a list or a table stays where it was and is shown again: its row keeps its
 * place while the list sorts again with its name now known (ui3/model.ts keepPlace), and when the
 * member comes back to the list (or the company opened in place) the row scrolls into view and is
 * highlighted for a moment. Target Companies and the Companies table use it.
 *
 * `markOpened` remembers the last company opened from a list for this visit only (nothing is
 * stored); `useFlashRow` reads it once when that list is on screen again. The highlight is a CSS
 * class (`row-flash`, pages.css and workbench.css): with reduced motion it is a still colour, and
 * the scroll jumps instead of gliding.
 */
import { useCallback, useEffect, useState } from "react";

/** How long the row stays highlighted. */
export const FLASH_MS = 2400;
/** How long after opening a company coming back still finds its row. */
const BACK_MS = 15 * 60_000;

let last: { list: string; id: string; at: number } | null = null;

/** A company was opened from `list` (its row's id). */
export function markOpened(list: string, id: string) {
  last = { list, id, at: Date.now() };
}

const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Scroll a row into view, by its `data-row` attribute. */
export function scrollToRow(id: string) {
  if (typeof document === "undefined") return;
  const sel = `[data-row="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "")}"]`;
  const el = document.querySelector(sel);
  if (!el) return;
  const r = el.getBoundingClientRect();
  // Already on screen: nothing moves under the member's eye.
  if (r.top >= 64 && r.bottom <= window.innerHeight - 24) return;
  el.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
}

/**
 * The row highlighted now in `list` (or null), and `flash(id)` to highlight one (after it opened in
 * place). `ready`: the list's rows are on screen. Coming back to the list highlights the company
 * opened from it, once.
 */
export function useFlashRow(list: string, ready: boolean): { flashId: string | null; flash: (id: string) => void } {
  const [flashId, setFlashId] = useState<string | null>(null);
  const flash = useCallback((id: string) => setFlashId(id), []);
  useEffect(() => {
    if (!ready || !last || last.list !== list || Date.now() - last.at > BACK_MS) return;
    const id = last.id;
    last = null;
    setFlashId(id);
  }, [ready, list]);
  useEffect(() => {
    if (!flashId) return;
    const t1 = setTimeout(() => scrollToRow(flashId), 80);
    const t2 = setTimeout(() => setFlashId(null), FLASH_MS);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [flashId]);
  return { flashId, flash };
}
