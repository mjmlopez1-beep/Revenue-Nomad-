"use client";

/**
 * The parts of the app whose code is fetched when they first open (a sheet, a page). Each is made here, around next/dynamic, so
 * a dropped connection never takes the page away:
 *
 *   on its way    a sheet shows its frame (after a moment: most are here before it), a page its own bones
 *   can't be had  the page stays. The sheet says "That didn't go through.", a page that it didn't load, each with a
 *                 button that asks again. next/dynamic keeps a failed load for good, so every ask makes the part anew
 *   gone          a release took the file away while the page was open: Try again reads the page again
 *
 *   const NoteSheet = onDemand((loading) => dynamic(() => import("./MoveNote").then((m) => m.NoteSheet), { ssr: false, loading }));
 *   const Crystal = onDemand((loading) => dynamic(() => import("./Crystal").then((m) => m.Crystal), { ssr: false, loading }), { wait: Bones });
 *
 * dynamic(() => import(...), { ssr: false }) stays written out at each place: that is what keeps a part out of the server's files.
 */
import { Component, createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type JSX, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { askMissedStyles, stylesMissed } from "../StyleLoad";
import { useLayer } from "../ui/layer";
import { IconX } from "../ui/shared";
import { Bone, Bones } from "./bones";
import { CodeMissed, LOADING_PATIENCE_MS } from "./states";
import "./onDemand.css";

export const MISSED_WORDS = "That didn't go through. Try again.";
/** A sheet's own headlines, with the button Try again under them. */
const SHEET_MISSED = "That didn't go through.";
const SHEET_LATE = "Merlin is taking a while.";

interface Opts {
  /**
   * What stands in a page's place while its code is on its way: its bones, with the app's Loading (states.tsx) in them, which says
   * so when it can't be had. Without it the part is a sheet. null: a part that shows nothing by itself, asked for again quietly.
   */
  wait?: ComponentType | null;
  /** false: the app counts this sheet in its own history (the Add form), so its frame puts nothing on it. */
  history?: false;
  /** The sheet's own class, where its frame needs it for its look (set-up). */
  className?: string;
}

/** The sheet a frame stands for. */
const Stand = createContext<{ close: () => void } & Omit<Opts, "wait">>({ close: () => {} });

/** The frame shows only when the sheet takes longer than this. */
const FRAME_AFTER_MS = 150;
/** Between Try again and the next draw: the frame before has given back focus and its entry on the history by then. */
const TURN_MS = 120;
/** A part that shows nothing is asked for again after this, or once the browser is online. */
const QUIET_MS = 15_000;

/* What takes a frame's place (the next frame, or the sheet) stands where it stood: no second slide, no flash of the page behind. */
let standing = 0;
let settle: ReturnType<typeof setTimeout> | undefined;
function useStanding() {
  useLayoutEffect(() => {
    standing++;
    return () => {
      standing--;
      const root = document.documentElement;
      root.setAttribute("data-sheet-here", "");
      clearTimeout(settle);
      settle = setTimeout(() => root.removeAttribute("data-sheet-here"), 400);
    };
  }, []);
}

/**
 * A sheet's frame: bones while it is on its way, or what it says and Try again. Until the sheet can't be had it is no dialog:
 * focus stays on the button that opened it, where the sheet gives it back when it closes.
 */
function Frame({ says, again, dialog }: { says?: string; again?: () => void; dialog?: boolean }) {
  const { close, history, className } = useContext(Stand);
  const ref = useRef<HTMLDivElement>(null);
  const title = useId();
  useStanding();
  useLayer(ref, dialog ? { onEscape: close, first: (root) => root, back: history } : { onEscape: close, tab: "free", take: false });
  return createPortal(
    <div className="tp-sheet-wrap tp-sheet-dialog" onClick={close} data-sheet-frame={dialog ? "missed" : says ? "late" : "wait"}>
      <div
        ref={ref}
        tabIndex={-1}
        className={`tp-sheet${className ? ` ${className}` : ""}`}
        {...(dialog ? { role: "dialog", "aria-modal": true, "aria-labelledby": title } : { role: "status", "aria-busy": !says })}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="tp-sheet-grab" aria-hidden />
        <div className="tp-sheet-head">
          <div className="tp-sheet-title" id={title}>
            {says ?? <><span className="sr-only">Loading</span><Bone w={180} h={20} /></>}
          </div>
          <button type="button" className="tp-iconbtn tp-iconbtn-dark" aria-label="Done" onClick={close}>
            <IconX />
          </button>
        </div>
        {says ? (
          <div className="tp-sheet-foot">
            <button type="button" className="btn btn-pine" data-retry onClick={again}>
              Try again
            </button>
          </div>
        ) : (
          <div className="tp-sheet-body bn">
            <Bones shape="panel" rows={2} />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** A sheet on its way: its code, or what it opens with. Past a loader's patience it says so (states.tsx), and still opens the moment it is here. */
export function SheetWait() {
  const [at, setAt] = useState<"soon" | "wait" | "late">(() => (standing > 0 ? "wait" : "soon"));
  useEffect(() => {
    if (at === "late") return;
    const t = setTimeout(() => setAt(at === "soon" ? "wait" : "late"), at === "soon" ? FRAME_AFTER_MS : LOADING_PATIENCE_MS);
    return () => clearTimeout(t);
  }, [at]);
  if (at === "soon") return null;
  return at === "late" ? <Frame says={SHEET_LATE} again={() => setAt("wait")} /> : <Frame />;
}

/** In place of a part that shows nothing by itself (it listens for the page). */
function Quiet({ again }: { again: () => void }) {
  useEffect(() => {
    const t = setTimeout(again, QUIET_MS);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", again);
    };
  }, [again]);
  return null;
}

/** The build's own error for a file of code that couldn't be fetched. */
type Miss = Error & { request?: string };
const isMiss = (e: unknown): e is Miss => e instanceof Error && e.name === "ChunkLoadError";

/** Catches a part that couldn't be fetched. Anything else that breaks is the page's to say (PageBoundary.tsx). */
class Caught extends Component<{ onMiss: (e: Miss) => void; missed: ReactNode; children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidCatch(error: unknown) {
    if (isMiss(error)) this.props.onMiss(error);
  }
  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (!isMiss(error)) throw error;
    return this.props.missed;
  }
}

const Nothing = () => null;

export default function onDemand<P>(make: (loading: () => JSX.Element) => ComponentType<P>, { wait, history, className }: Opts = {}): ComponentType<P> {
  const Wait = wait ?? (wait === null ? Nothing : SheetWait);
  const loading = () => <Wait />;
  let part = make(loading);
  return function OnDemand(props: P) {
    // `go`: draw it. Stylesheets that couldn't be fetched before are asked for first, so nothing opens without its look.
    const [ask, setAsk] = useState(() => ({ n: 0, go: !stylesMissed() }));
    const gone = useRef(false);
    const close = useRef<(() => void) | undefined>(undefined);
    close.current = (props as { onClose?: () => void } | undefined)?.onClose;
    const stand = useMemo(() => ({ close: () => close.current?.(), history, className }), []);
    // Only a member's tap reads the page again: a part that shows nothing asks by itself, maybe while they are typing.
    const again = useMemo(() => () => (gone.current && wait !== null ? window.location.reload() : setAsk((x) => ({ n: x.n + 1, go: false }))), []);
    useEffect(() => {
      if (ask.go) return;
      let live = true;
      void Promise.all([askMissedStyles(), new Promise((done) => setTimeout(done, TURN_MS))]).then(() => live && setAsk((x) => ({ ...x, go: true })));
      return () => {
        live = false;
      };
    }, [ask]);
    const onMiss = (e: Miss) => {
      part = make(loading);
      if (e.request) void fetch(e.request, { method: "HEAD", cache: "no-store" }).then((r) => void (gone.current = r.status === 404), () => {});
    };
    const Part = part as ComponentType<object>;
    const missed =
      wait === null ? <Quiet again={again} />
      : wait ? <CodeMissed.Provider value={again}><Wait /></CodeMissed.Provider>
      : <Frame says={SHEET_MISSED} again={again} dialog />;
    return (
      <Stand.Provider value={stand}>
        <Caught key={ask.n} onMiss={onMiss} missed={missed}>
          {ask.go ? <Part {...(props as object)} /> : <Wait />}
        </Caught>
      </Stand.Provider>
    );
  };
}
