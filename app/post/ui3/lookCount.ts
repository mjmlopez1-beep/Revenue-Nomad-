"use client";

/**
 * The number on the "Who's looking" tab (Crystal.tsx): companies at the member in the last 7 days (GET /api/visitors/mine?count=1).
 * Read when Crystal Ball opens, at most every 5 minutes, and set by the page itself once it is on screen (Looking.tsx).
 */
import { useEffect, useSyncExternalStore } from "react";

const AGAIN_MS = 5 * 60_000;
let n = 0;
let at = 0;
const subs = new Set<() => void>();
export function setLookCount(v: number) {
  at = Date.now();
  if (v === n) return;
  n = v;
  subs.forEach((f) => f());
}
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function useLookCount(on: boolean): number {
  useEffect(() => {
    if (!on || Date.now() - at < AGAIN_MS) return;
    at = Date.now();
    void fetch("/api/visitors/mine?count=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { n?: number } | null) => typeof j?.n === "number" && setLookCount(j.n), () => {});
  }, [on]);
  return useSyncExternalStore(sub, () => n, () => 0);
}
