"use client";

/**
 * What an answer on "Your first reply" did, with its Undo (FirstReply.tsx): one line of the page at the top of Home, so it never
 * covers a button. It stays, wherever the member goes meanwhile, until the next answer, its X, or the end of the time an answer can
 * be taken back (lib/pipeline.ts MARK_UNDO_MS). What went wrong, "Undone.", and a note on its way (its Undo has 30 seconds) are
 * ordinary messages.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { MARK_UNDO_MS } from "@/lib/pipeline";
import { ToastClose, type ToastFn } from "../../ui/shared";

interface Said {
  text: string;
  undo: () => void;
  until: number;
}
/** A little before the server stops taking it back: an Undo on the page is one that works. */
const STAYS_MS = MARK_UNDO_MS - 15_000;
let now: Said | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
function put(v: Said | null) {
  clearTimeout(timer);
  now = v;
  if (v) timer = setTimeout(() => put(null), STAYS_MS);
  subs.forEach((f) => f());
}
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** The plan's own messages: an answer's is kept at the top of Home, any other is an ordinary message. */
export const planToast =
  (toast: ToastFn): ToastFn =>
  (text, err, opts) =>
    opts?.keep && opts.action ? put({ text, undo: opts.action.onClick, until: Date.now() + STAYS_MS }) : toast(text, err, opts);

/** `live`: drawn before there is anything to say, so what comes is read out. */
export function PlanSaid({ live = false }: { live?: boolean }) {
  const v = useSyncExternalStore(sub, () => now, () => null);
  const box = useRef<HTMLDivElement>(null);
  // Brought into view when it is said, and left where it is when Home is opened again.
  useEffect(() => {
    if (v && v.until - Date.now() > STAYS_MS - 5000) box.current?.scrollIntoView({ block: "nearest" });
  }, [v]);
  // A phone put away stops the timer: what ran out meanwhile goes the moment the page is back.
  useEffect(() => {
    const back = () => void (now && Date.now() > now.until && put(null));
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  if (!v && !live) return null;
  return (
    <div ref={box} className={`rp-said${v ? "" : " none"}`} data-plan-said={v ? "1" : "0"}>
      <span role="status">{v?.text}</span>
      {v ? (
        <>
          <button type="button" data-plan-undo onClick={() => (put(null), v.undo())}>
            Undo
          </button>
          <ToastClose onClick={() => put(null)} />
        </>
      ) : null}
    </div>
  );
}
