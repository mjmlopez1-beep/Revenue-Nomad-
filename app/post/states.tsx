"use client";

/**
 * The app's three states, one design each, used everywhere a page or a list waits, has nothing, or failed
 * (owner, production audit 2026-12-07):
 *
 *   Loading   the page's own shape in bones with a light sweep (bones.tsx), named for a screen reader (role="status")
 *   Empty     a heading that says what is missing, at most one line, and the one action that fixes it
 *   Failed    what didn't load, a line, and Try again. Always: a failed state without a way to retry is not allowed
 *
 * Each carries data-state ("loading", "empty", "error") so the layout check finds them. Light, in the page's own tokens.
 *
 * No loader stays for good (owner audit 2026-12-10, REL-2: "Loading your companies" for over a minute, nothing to tap).
 * A Loading still on screen after LOADING_PATIENCE_MS says so and offers Try again: `retry` asks for what it waits on
 * again (a tap is never held back by the page's read guard, app/ui/netGuard.ts), and without one the page is read again.
 * That is a moment Merlin speaks, so the bones give way to the crystal ball (ball.tsx), the words and the button.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { failedBusy } from "../ui/netGuard";
import { BallArt } from "./ball";
import { Bones, type BoneShape } from "./bones";
import "./states.css";

/** How long a loader may stay before it offers Try again. Longer than any honest read on a slow connection. */
export const LOADING_PATIENCE_MS = 12_000;
export const LOADING_SLOW_WORDS = "This is taking longer than it should.";
/** Asks again for a page's code that couldn't be fetched (onDemand.tsx). Set around the page's own loader, which then says so where it stands. */
export const CodeMissed = createContext<(() => void) | null>(null);

export function Loading({
  line = "Loading",
  big,
  mark,
  retry,
  shape = "list",
  rows,
  head,
  pills,
  what,
}: {
  /** What is loading, for a screen reader ("Loading your companies"). Never drawn. */
  line?: string;
  /** A whole page's first load: the wait fills the page. */
  big?: boolean;
  mark?: string;
  retry?: (() => void) | null;
  /** The shape of what is coming (bones.tsx). */
  shape?: BoneShape;
  rows?: number;
  /** The page's name above the bones, where the page is not here to draw its own (true: a bar in its place). */
  head?: string | boolean;
  /** A list's row of filters above it. */
  pills?: boolean;
  /** A part of a page or a sheet: its own name, for when its code can't be fetched ("Your invite link didn't load."). */
  what?: string;
}) {
  const [slow, setSlow] = useState(false);
  // Each ask gets its own patience: Try again starts the wait over.
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), LOADING_PATIENCE_MS);
    return () => clearTimeout(t);
  }, [asks]);
  const again = useContext(CodeMissed);
  if (again) return <Failed what={what ?? (typeof head === "string" ? head : "This page")} line={UNREACHED_WORDS} retry={again} />;
  return (
    <div className={`st-loading u3-wait bn${slow ? " st-state" : ""}${big ? " big" : ""}`} role="status" aria-busy data-state="loading" data-shape={shape} data-loading={mark} data-slow={slow || undefined}>
      <span className="sr-only">{line}</span>
      {slow ? (
        <>
          <BallArt size={big ? 200 : 144} />
          <div className="st-acts st-slow">
            <span className="st-line m-small">{LOADING_SLOW_WORDS}</span>
            <button
              type="button"
              className="m-btn m-btn-secondary m-btn-sm st-retry"
              data-retry
              onClick={() => {
                // The wait starts again with the new ask.
                setSlow(false);
                setAsks((n) => n + 1);
                (retry ?? reloadPage)();
              }}
            >
              Try again
            </button>
          </div>
        </>
      ) : (
        <Bones shape={shape} rows={rows} head={head} pills={pills} />
      )}
    </div>
  );
}

export function Empty({ title, line, action, className }: { title: ReactNode; line?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`st-state st-empty${className ? ` ${className}` : ""}`} data-state="empty">
      <b className="st-title">{title}</b>
      {line && <p className="st-line">{line}</p>}
      {action && <div className="st-acts">{action}</div>}
    </div>
  );
}

/** Why a read failed, for the member: the server said it was busy, or it could not be reached (app/ui/netGuard.ts). */
export const BUSY_WORDS = "Merlin is busy right now. Try again in a moment.";
export const UNREACHED_WORDS = "Merlin couldn't be reached. Check your connection and try again.";
export const failedWords = () => (failedBusy() ? BUSY_WORDS : UNREACHED_WORDS);

export function Failed({ what, line, retry, mark }: { what: string; line?: ReactNode; retry: () => void; mark?: string }) {
  return (
    <div className="st-state st-failed" role="alert" data-state="error" data-loading={mark}>
      <b className="st-title">{what} didn&apos;t load.</b>
      <p className="st-line">{line ?? failedWords()}</p>
      <div className="st-acts">
        <button type="button" className="m-btn m-btn-secondary st-retry" data-retry onClick={retry}>
          Try again
        </button>
      </div>
    </div>
  );
}

/** A retry for a state that has no better one: read the page again. */
export const reloadPage = () => {
  if (typeof window !== "undefined") window.location.reload();
};
