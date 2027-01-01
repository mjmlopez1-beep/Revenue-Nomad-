"use client";

import { useCallback, useLayoutEffect, useRef, type MouseEvent } from "react";

/** Taps are left alone this long once the rows under them move. */
const STILL_MS = 500;
/** On both Who's looking pages (Looking.tsx and look2/Look2.tsx) and Fractionals: when one of these rows goes ("Wrong company?", "Not a fit"), the next company takes its place under the finger: the second half of a double tap does nothing. */
export function useStill(keys: readonly string[]): (e: MouseEvent<HTMLElement>) => void {
  const had = useRef(keys);
  const until = useRef(0);
  useLayoutEffect(() => {
    if (had.current.some((k) => !keys.includes(k))) until.current = performance.now() + STILL_MS;
    had.current = keys;
  }, [keys]);
  return useCallback((e) => void (performance.now() < until.current && (e.preventDefault(), e.stopPropagation())), []);
}
