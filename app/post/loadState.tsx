"use client";

/**
 * Four states, kept apart everywhere a count or an empty message renders (trust audit, 2026-12-04):
 *
 *   loading   the answer isn't here yet: a skeleton or "Loading", never "0" and never "No one matches"
 *   error     the answer failed: say so, with Try again
 *   empty     the answer came back with nothing: only now a zero, and only now "clear the filters"
 *   ready     the answer came back with rows
 *
 * A count is a number once its answer is here, else null. Count draws null as a skeleton; countText
 * says "Loading" where only text fits (an <option>, a title). phaseOf picks the state from the parts.
 */
import "./loadState.css";

export { countOf, countText, phaseOf, type Phase } from "./loadPhase";

/** A count on screen: a short skeleton while it is on its way, never "0". */
export function Count({ n, className }: { n: number | null | undefined; className?: string }) {
  if (n == null)
    return (
      <span className={`ld-count${className ? ` ${className}` : ""}`} role="img" aria-label="Loading" data-loading="count">
        <span aria-hidden />
      </span>
    );
  return <span className={className}>{n.toLocaleString("en-US")}</span>;
}

/** Where a list will be: a few quiet lines and "Loading people", never an empty message. */
export function ListLoading({ line, rows = 4 }: { line: string; rows?: number }) {
  return (
    <div className="ld-list" role="status" aria-busy data-loading="list">
      <p className="ld-list-t">{line}</p>
      {Array.from({ length: rows }, (_, k) => (
        <span key={k} className="ld-line" style={{ width: `${[92, 78, 86, 64, 72][k % 5]}%` }} aria-hidden />
      ))}
    </div>
  );
}

/** The answer failed: what didn't load, and Try again. Never a zero. */
export function ListFailed({ what, retry, line }: { what: string; retry?: (() => void) | null; line?: string }) {
  return (
    <div className="ld-failed" role="alert" data-loading="failed">
      <b>{what} didn&apos;t load.</b>
      <span>{line ?? "Merlin couldn't be reached. Check your connection and try again."}</span>
      {retry && (
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
