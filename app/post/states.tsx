"use client";

/**
 * The app's three states, one design each, used everywhere a page or a list waits, has nothing, or failed
 * (owner, production audit 2026-12-07):
 *
 *   Loading   the garden drawing with one line under it (role="status")
 *   Empty     a heading that says what is missing, at most one line, and the one action that fixes it
 *   Failed    what didn't load, a line, and Try again. Always: a failed state without a way to retry is not allowed
 *
 * Each carries data-state ("loading", "empty", "error") so the layout check finds them. Light, in the page's own tokens.
 *
 * No loader stays for good (owner audit 2026-12-10, REL-2: "Loading your companies" for over a minute, nothing to tap).
 * A Loading still on screen after LOADING_PATIENCE_MS says so and offers Try again: `retry` asks for what it waits on
 * again (a tap is never held back by the page's read guard, app/ui/netGuard.ts), and without one the page is read again.
 */
import { useEffect, useState, type ReactNode } from "react";
import "./states.css";

/** How long a loader may stay before it offers Try again. Longer than any honest read on a slow connection. */
export const LOADING_PATIENCE_MS = 12_000;
export const LOADING_SLOW_WORDS = "This is taking longer than it should.";

export function Loading({ line = "Loading", big, mark, retry }: { line?: string; big?: boolean; mark?: string; retry?: (() => void) | null }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), LOADING_PATIENCE_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={`st-state st-loading u3-wait${big ? " big" : ""}`} role="status" aria-busy data-state="loading" data-loading={mark} data-slow={slow || undefined}>
      <svg className="u3-loader" viewBox="0 0 140 120" width="140" height="120" aria-hidden="true" focusable="false">
        <path className="u3-ld-ground" d="M8 112H132" />
        <path className="u3-ld-line" d="M70 112V96A30 8 0 0 0 130 96V112M70 96A30 8 0 0 1 130 96" />
        <path className="u3-ld-line" d="M78 92V80A22 6 0 0 0 122 80V92" />
        <path className="u3-ld-line" d="M78 80A22 6 0 0 1 122 80" />
        <path className="u3-ld-line" d="M88 76V54A12 12 0 0 1 112 54V76" />
        <path className="u3-ld-line" d="M94 76V58A6 6 0 0 1 106 58V76" />
        <path className="u3-ld-line" d="M28 112C26 98 28 86 32 78C36 86 38 98 36 112Z" />
        <path className="u3-ld-line" d="M44 112C43 102 44 94 47 88C50 94 51 102 50 112Z" />
        <path className="u3-ld-path" pathLength="100" d="M16 110C34 110 48 106 64 104S84 98 86 92S92 86 100 84L100 70" />
        <circle className="u3-ld-you" cx="16" cy="110" r="4" />
        <circle className="u3-ld-end" cx="100" cy="68" r="3" />
      </svg>
      <span className="st-line m-small">{line}</span>
      {slow && (
        <div className="st-acts st-slow">
          <span className="st-line m-small">{LOADING_SLOW_WORDS}</span>
          <button
            type="button"
            className="m-btn m-btn-secondary m-btn-sm st-retry"
            data-retry
            onClick={() => {
              // The wait starts again with the new ask.
              setSlow(false);
              (retry ?? reloadPage)();
            }}
          >
            Try again
          </button>
        </div>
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

export function Failed({ what, line, retry, mark }: { what: string; line?: ReactNode; retry: () => void; mark?: string }) {
  return (
    <div className="st-state st-failed" role="alert" data-state="error" data-loading={mark}>
      <b className="st-title">{what} didn&apos;t load.</b>
      <p className="st-line">{line ?? "Merlin couldn't be reached. Check your connection and try again."}</p>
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
