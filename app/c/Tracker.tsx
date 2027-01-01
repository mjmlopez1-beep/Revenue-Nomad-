"use client";

/**
 * What a shared case study page (/c/<token>) tells its sender, first-party only: one open a page
 * load, the seconds the page was on screen (counted only while the tab is visible), and each section
 * ([data-sec]) that came a third into view. Sent to Merlin's own POST /api/c every 15 seconds and when
 * the page is hidden or closed. No cookie but the one Merlin's own beacon sets, no third-party script,
 * nothing about the reader's device beyond what the server needs to skip link-preview robots. The page
 * says so in plain words (VIEW_NOTE).
 */
import { useEffect } from "react";

const URL = "/api/c";
const FLUSH_MS = 15_000;

export function CaseTracker({ token }: { token: string }) {
  useEffect(() => {
    let ms = 0;
    let last = document.visibilityState === "visible" ? Date.now() : 0;
    const reached = new Set<string>();
    let queue: Record<string, unknown>[] = [{ t: "open" }];
    const take = () => {
      if (last) {
        const now = Date.now();
        ms += now - last;
        last = now;
      }
      const evs = [...queue];
      queue = [];
      if (ms >= 1000) {
        evs.push({ t: "sec", ms: Math.min(ms, 60_000) });
        ms = 0;
      }
      return evs;
    };
    const send = (beacon: boolean) => {
      const events = take();
      if (!events.length) return;
      const body = JSON.stringify({ token, events });
      if (beacon && typeof navigator.sendBeacon === "function" && navigator.sendBeacon(URL, new Blob([body], { type: "text/plain" }))) return;
      void fetch(URL, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(() => null);
    };
    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                const id = (e.target as HTMLElement).dataset.sec ?? "";
                if (e.isIntersecting && id && !reached.has(id)) {
                  reached.add(id);
                  queue.push({ t: "reach", id });
                }
              }
            },
            { threshold: 0.33 },
          )
        : null;
    document.querySelectorAll<HTMLElement>("[data-sec]").forEach((el) => io?.observe(el));
    const vis = () => {
      if (document.visibilityState === "visible") {
        last = Date.now();
      } else {
        send(true);
        last = 0;
      }
    };
    const hide = () => send(true);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", hide);
    // The open goes at once; the rest every 15 seconds.
    const t0 = window.setTimeout(() => send(false), 300);
    const iv = window.setInterval(() => send(false), FLUSH_MS);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(iv);
      io?.disconnect();
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("pagehide", hide);
    };
  }, [token]);
  return null;
}
