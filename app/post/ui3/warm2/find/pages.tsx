"use client";

/** A list read a page at a time, each page put under the last ("See 24 more"). */
import { useCallback, useEffect, useRef, useState } from "react";
import { FW_MORE, FW_PAGE } from "@/lib/paths/findwhoCore";
import { useW2, type Read } from "../data";

export function usePages<T extends { on: true; from: number; rows: unknown[] }>(q: string): { first: T | null; pages: T[]; /** Where the next page starts. */ next: number; more: () => void; busy: boolean; failed: string | null; reload: () => void; gone: boolean } {
  const [extra, setExtra] = useState<{ q: string; of: T | null; list: T[] }>({ q, of: null, list: [] });
  const [busy, setBusy] = useState(false);
  const r: Read<T> & { gone: boolean } = useW2<T>(q);
  const first = r.data;
  // A new first page (something was kept, or connected) starts the list again: old pages under a new one would repeat people.
  const list = extra.q === q && extra.of === first ? extra.list : [];
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const next = FW_PAGE + list.length * FW_MORE;
  const more = useCallback(async () => {
    if (!first) return;
    setBusy(true);
    const from = next;
    try {
      const a = await fetch(`/api/paths?w2=${q}&from=${from}`, { cache: "no-store" });
      const j = (await a.json().catch(() => ({}))) as { w2?: T };
      if (live.current && a.ok && j.w2?.on) setExtra({ q, of: first, list: [...list, j.w2] });
    } catch {
      /* the button stays, to press again */
    }
    if (live.current) setBusy(false);
  }, [q, first, list, next]);
  return { first, pages: first ? [first, ...list] : [], next, more: () => void more(), busy, failed: r.failed, reload: r.reload, gone: r.gone };
}

export function More({ left, onMore, busy }: { left: number; onMore: () => void; busy: boolean }) {
  if (left <= 0) return null;
  return (
    <button type="button" className="bi-more" disabled={busy} onClick={onMore}>
      {`See ${Math.min(left, FW_MORE).toLocaleString("en-US")} more`}
    </button>
  );
}
