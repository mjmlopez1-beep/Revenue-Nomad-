"use client";

/** The member's website as it happens (GET /api/visitors/mine?live=): asked again by itself while the page is in view. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveView } from "@/lib/visitors/liveView";

const API = "/api/visitors/mine";
export async function readLive(id: string): Promise<LiveView | null> {
  try {
    const r = await fetch(`${API}?live=${encodeURIComponent(id)}`, { cache: "no-store" });
    return r.ok ? ((await r.json()) as LiveView) : null;
  } catch {
    return null;
  }
}
export function useLive(id: string | null, everyMs: number): { v: LiveView | null; failed: boolean; again: () => void } {
  const [v, setV] = useState<LiveView | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const now = useRef(id);
  if (now.current !== id) (now.current = id), v && setV(null);
  const read = useCallback(async () => {
    if (!id || busy.current) return;
    busy.current = true;
    const r = await readLive(id);
    busy.current = false;
    if (now.current !== id) return;
    setFailed(!r);
    if (r) setV(r);
  }, [id]);
  useEffect(() => {
    if (!id) return;
    void read();
    const seen = () => document.visibilityState === "visible" && void read();
    const t = window.setInterval(seen, everyMs);
    // Back from the tab their website opened in: now, not at the next turn.
    document.addEventListener("visibilitychange", seen);
    return () => (window.clearInterval(t), document.removeEventListener("visibilitychange", seen));
  }, [id, read, everyMs]);
  return { v, failed, again: () => void read() };
}
