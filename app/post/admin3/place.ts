"use client";

/**
 * Where you are in the new admin, in the address's hash (#/people, #/p/<id>). The app keeps its own mark in each history
 * entry (app/post/TradingPost.tsx `tpd`), so every move here is an entry with the same mark: Back goes through the admin's
 * pages first, and the app stays where it is.
 */
import { useEffect, useState } from "react";

const MOVED = "a3-move";
const at = () => (typeof window === "undefined" ? "" : window.location.hash.replace(/^#\/?/, ""));
/** The hash a link opened Merlin with: the app writes its own address over it before the admin has loaded. */
let first = at();
const write = (how: "pushState" | "replaceState", to: string) => window.history[how]({ ...window.history.state }, "", `${window.location.pathname}${window.location.search}#/${to}`);

export function goTo(to: string): void {
  if (to === at()) return;
  write("pushState", to);
  window.dispatchEvent(new Event(MOVED));
}
/** The page the address names, and again when it changes. */
export function useHash(): string {
  const [h, setH] = useState(() => at() || first);
  useEffect(() => {
    if (!at() && first) write("replaceState", first);
    first = "";
    const on = () => setH(at());
    window.addEventListener("popstate", on);
    window.addEventListener("hashchange", on);
    window.addEventListener(MOVED, on);
    return () => {
      window.removeEventListener("popstate", on);
      window.removeEventListener("hashchange", on);
      window.removeEventListener(MOVED, on);
    };
  }, []);
  return h;
}
