"use client";

/**
 * What an answer on "Your first reply" did, with its Undo (FirstReply.tsx): one line of the page at the top of Home, so it never
 * covers a button. It stays, wherever the member goes meanwhile and over a reload of this tab, until the next answer, its X, or the
 * end of the time an answer can be taken back (lib/pipeline.ts MARK_UNDO_MS). It goes once its Undo went through, never before. What
 * went wrong, "Undone.", and a note on its way (its Undo has 30 seconds) are ordinary messages.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MARK_UNDO_MS } from "@/lib/pipeline";
import { ToastClose, useToast, type ToastFn, type ToastOpts } from "../../ui/shared";
import { trySave } from "../../ui/tryAgain";
import { wayPost } from "../network/useWays";
import { pipelineAct } from "../pipelineStore";
import { useApp } from "../shell/pages";
import { useUi } from "../ui";
import { loadDay } from "./homeDayStore";

interface Said {
  text: string;
  undo: NonNullable<ToastOpts["keep"]>;
  until: number;
  /** Whose: another member signing in on this tab never sees it. */
  by: string;
}
/** A little before the server stops taking it back: an Undo on the page is one that works. */
const STAYS_MS = MARK_UNDO_MS - 15_000;
const KEPT = "merlin:plan-said";
let now: Said | null = null;
let read = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
function put(v: Said | null) {
  clearTimeout(timer);
  now = v;
  if (v) timer = setTimeout(() => put(null), v.until - Date.now());
  try {
    if (v) sessionStorage.setItem(KEPT, JSON.stringify(v));
    else sessionStorage.removeItem(KEPT);
  } catch {
    // No storage (a private window): it lives as long as the page.
  }
  subs.forEach((f) => f());
}
/** After a reload of the tab: what it had, while its Undo still works. */
function restore(by: string) {
  if (now && now.by !== by) put(null);
  if (read) return;
  read = true;
  try {
    const v = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as Said | null;
    if (v) put(v.by === by && v.until > Date.now() && typeof v.text === "string" && !!v.undo?.do ? v : null);
  } catch {
    put(null);
  }
}
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** The plan's own messages: an answer's is kept at the top of Home, any other is an ordinary message. */
export const planToast =
  (toast: ToastFn, by: string): ToastFn =>
  (text, err, opts) =>
    opts?.keep ? put({ text, undo: opts.keep, until: Date.now() + STAYS_MS, by }) : toast(text, err, opts);

/** `live`: drawn before there is anything to say, so what comes is read out. */
export function PlanSaid({ live = false }: { live?: boolean }) {
  const ui = useUi();
  const toast = useToast();
  const me = useApp().me.id;
  const v = useSyncExternalStore(sub, () => now, () => null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => restore(me), [me]);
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
  const undo = async (x: Said) => {
    setBusy(true);
    const r = x.undo.do.type === "move" ? await ui.act(x.undo.do, { quiet: true, silentError: true }) : await pipelineAct(x.undo.do);
    setBusy(false);
    // A dropped connection or a busy server: the line stays, and so does its Undo. An answer that can't be taken back anymore says so once.
    if ((r.ok || !/try again\.$/i.test(r.message)) && now === x) put(null);
    const way = x.undo.way;
    if (r.ok && way && !(await trySave(toast, () => wayPost(way, { do: "drop" })))) return void loadDay();
    toast(r.message || (r.ok ? "Undone." : "That didn't go through. Try again."), !r.ok);
    void loadDay();
  };
  if (!v && !live) return null;
  return (
    <div ref={box} className={`rp-said${v ? "" : " none"}`} data-plan-said={v ? "1" : "0"}>
      <span role="status">{v?.text}</span>
      {v ? (
        <>
          <button type="button" data-plan-undo disabled={busy} aria-busy={busy} onClick={() => void undo(v)}>
            Undo
          </button>
          <ToastClose onClick={() => put(null)} />
        </>
      ) : null}
    </div>
  );
}
