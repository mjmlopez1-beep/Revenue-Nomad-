"use client";

/**
 * A list's active filter kept in the page's address (release review 2026-12-11: Proposals on Accepted, a proposal opened
 * from search, then Back, came back on All). The filter rides in its own key (?pf= on Proposals, ?cf= on Contracts) on
 * the page's current history entry, so Back, a reload or a shared link opens the same filter. The shell keeps the key
 * while the page is on screen (TradingPost.tsx hrefOf). The default says nothing in the address.
 */
import { useCallback, useState } from "react";

/** The filter the address names, when it is one of `allowed`; else `fallback`. */
export function filterFromUrl<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const v = new URLSearchParams(window.location.search).get(key);
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Write the filter into the current history entry (no new entry: Back still leaves the page). */
export function filterToUrl(key: string, value: string, fallback: string): void {
  if (typeof window === "undefined") return;
  try {
    const u = new URL(window.location.href);
    if (value === fallback) u.searchParams.delete(key);
    else u.searchParams.set(key, value);
    const next = `${u.pathname}${u.search}${u.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", next);
  } catch {
    /* an address that can't be written leaves the filter in the page alone */
  }
}

/** useState for a list filter that starts from, and writes to, the address. */
export function useUrlFilter<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => filterFromUrl(key, allowed, fallback));
  const set = useCallback(
    (x: T) => {
      setV(x);
      filterToUrl(key, x, fallback);
    },
    [key, fallback],
  );
  return [v, set];
}
