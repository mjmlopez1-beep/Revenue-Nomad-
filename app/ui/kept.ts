"use client";

/**
 * A text field that keeps its own text (join, claim and sign-in forms). Held in state, text typed while the page was still
 * busy (a visitor's first seconds) was wiped, and they were asked for it again. So the box is the truth: `read()` is what
 * it shows now, or showed last when it is off screen. `value` is for drawing (an address said back), never for sending.
 * Give the input a `key` of its own: two steps' boxes in one place must not be one box.
 */
import { useCallback, useRef, useState } from "react";

export function useKept(initial: string | (() => string) = "") {
  const [first] = useState(initial);
  const [value, setValue] = useState(first);
  const el = useRef<HTMLInputElement | null>(null);
  const last = useRef(first);
  const ref = useCallback((node: HTMLInputElement | null) => {
    if (node) {
      // Back on screen (another step, a closed panel opened again): what was typed is still in it.
      if (!node.value && last.current) node.value = last.current;
    } else if (el.current) last.current = el.current.value;
    el.current = node;
  }, []);
  const read = useCallback(() => (el.current ? el.current.value : last.current), []);
  const set = useCallback((v: string) => {
    last.current = v;
    if (el.current && el.current.value !== v) el.current.value = v;
    setValue(v);
  }, []);
  return { value, read, set, el, box: { ref, defaultValue: first }, typed: setValue };
}
