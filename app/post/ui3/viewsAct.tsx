"use client";

/** A page's own button at the right of the tabs over it (ViewBar.tsx draws the place for it): Your card, Refer a company. */
import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

let host: HTMLElement | null = null;
const subs = new Set<() => void>();
const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const setActHost = (el: HTMLElement | null) => {
  if (el === host) return;
  host = el;
  // After React's own commit: a page listening draws again in the next one.
  queueMicrotask(() => subs.forEach((f) => f()));
};

export function ViewsAct({ children }: { children: ReactNode }) {
  const el = useSyncExternalStore(sub, () => host, () => null);
  return el ? createPortal(children, el) : null;
}
