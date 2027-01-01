"use client";

/** What Warm paths reads (GET /api/paths?w2=…), kept for the visit and read again when something it rests on changed. */
import { useCallback, useEffect, useState } from "react";
import type { W2Hit } from "@/lib/paths/warm2Core";
import { errorText } from "../../../ui/shared";
import { onPathsChanged } from "../../network/usePaths";

type Got = { value: unknown; failed: string | null; ver: number };
const kept = new Map<string, Got>();
let ver = 0;
const subs = new Set<() => void>();
/** Something changed (an ask, a connect, a file): what shows stays up while each open read is asked again. */
export function staleW2() {
  ver++;
  subs.forEach((f) => f());
}
if (typeof window !== "undefined") onPathsChanged(staleW2);

export interface Read<T> {
  data: T | null;
  failed: string | null;
  reload: () => void;
}
export function useW2<T extends { on: true }>(q: string | null): Read<T> & { gone: boolean } {
  const [, draw] = useState(0);
  const load = useCallback(async () => {
    if (!q) return;
    const at = ver;
    let got: Got;
    try {
      const r = await fetch(`/api/paths?w2=${q}`, { cache: "no-store" });
      const j = (await r.json().catch(() => ({}))) as { w2?: unknown; error?: string };
      got = r.ok && j.w2 ? { value: j.w2, failed: null, ver: at } : { value: kept.get(q)?.value ?? null, failed: errorText(r.status, j.error, "Merlin couldn't load this. Try again."), ver: at };
    } catch {
      got = { value: kept.get(q)?.value ?? null, failed: "Check your connection and try again.", ver: at };
    }
    // An answer asked for before the last change never lands on a newer one.
    if ((kept.get(q)?.ver ?? -1) > at) return;
    kept.set(q, got);
    draw((n) => n + 1);
  }, [q]);
  useEffect(() => {
    if (!q) return;
    void load();
    const f = () => void load();
    subs.add(f);
    return () => void subs.delete(f);
  }, [q, load]);
  const k = q ? kept.get(q) : undefined;
  const v = k?.value as (T & { none?: boolean }) | null | undefined;
  return { data: v && v.on ? v : null, failed: k?.failed ?? null, gone: !!v && !v.on, reload: () => void load() };
}

export async function w2Post<T>(body: Record<string, unknown>): Promise<{ ok: true; j: T } | { ok: false; error: string }> {
  try {
    const r = await fetch("/api/paths", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    return r.ok ? { ok: true, j } : { ok: false, error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { ok: false, error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
export const searchW2 = async (q: string) => {
  const r = await w2Post<{ w2?: W2Hit }>({ op: "w2search", q });
  return r.ok ? { hit: r.j.w2 ?? null, error: null } : { hit: null, error: r.error };
};
