"use client";

/**
 * A tap before the page is ready. A public page's words arrive in its first HTML, so on a slow phone a button can be tapped
 * before its code is up, and the tap was lost. A line in that same HTML (earlyTapLine.ts) remembers it; the page asks once, when it is
 * ready, and the tap happens then, once however often it was tapped. Only buttons marked data-early, which open a step and
 * never send or save anything (the join form's email step only opens the name step). A later
 * tap anywhere else forgets it.
 */
import { useEffect } from "react";

declare global {
  interface Window {
    earlyTap?: { el: HTMLElement | null; ready: boolean };
  }
}

/** The page is ready: what was tapped early is tapped now. */
export function useEarlyTap(): void {
  useEffect(() => {
    const s = window.earlyTap;
    if (!s || s.ready) return;
    s.ready = true;
    if (s.el?.isConnected) s.el.click();
  }, []);
}
