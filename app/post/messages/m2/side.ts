"use client";

/**
 * What a pod is after, beside its conversation (GET /api/pods?side=): read when the conversation opens, when the member comes back
 * to the tab and when they add a company themselves. Never on a clock, so an open conversation costs nothing more while it waits.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { PodSide } from "@/lib/pods/index";

const kept = new Map<string, { v: PodSide | null; at: number }>();
const going = new Map<string, Promise<void>>();
const subs = new Set<() => void>();
/** Asked for again within this long by the cards and the panel of one conversation: one read. */
const FRESH_MS = 20_000;

export function freshSide(pod: string): Promise<void> {
  const on = going.get(pod);
  if (on) return on;
  const p = fetch(`/api/pods?side=${encodeURIComponent(pod)}`, { cache: "no-store" })
    .then(async (r) => {
      const v = r.ok ? ((await r.json()) as PodSide) : kept.get(pod)?.v ?? null;
      kept.set(pod, { v, at: Date.now() });
    })
    .catch(() => void kept.set(pod, { v: kept.get(pod)?.v ?? null, at: Date.now() }))
    .finally(() => {
      going.delete(pod);
      subs.forEach((f) => f());
    });
  going.set(pod, p);
  return p;
}

const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export function usePodSide(pod: string | null): PodSide | null {
  useEffect(() => {
    if (!pod) return;
    const see = () => {
      if (document.visibilityState === "visible" && Date.now() - (kept.get(pod)?.at ?? 0) > FRESH_MS) void freshSide(pod);
    };
    see();
    document.addEventListener("visibilitychange", see);
    return () => document.removeEventListener("visibilitychange", see);
  }, [pod]);
  return useSyncExternalStore(sub, () => (pod ? kept.get(pod)?.v ?? null : null), () => null);
}
