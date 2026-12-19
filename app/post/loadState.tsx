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
import type { BoneShape } from "./bones";
import { Failed, Loading, reloadPage } from "./states";
import { Num } from "../ui/Num";

export { countOf, countText, phaseOf, type Phase } from "./loadPhase";

/** A count on screen: a short skeleton while it is on its way, never "0"; 1.2K past 999 (lib/compactCount.ts). */
export function Count({ n, className }: { n: number | null | undefined; className?: string }) {
  if (n == null)
    return (
      <span className={`ld-count${className ? ` ${className}` : ""}`} role="img" aria-label="Loading" data-loading="count">
        <span aria-hidden />
      </span>
    );
  // Past 999 in its short form (1.2K), the exact count in the title.
  return <Num n={n} className={className} />;
}

/** Where a list will be: the app's one loading state (states.tsx Loading), a table's rows in bones, never an empty message. */
export function ListLoading({ line, rows, shape = "table" }: { line: string; rows?: number; shape?: BoneShape }) {
  return <Loading line={line} mark="list" shape={shape} rows={rows} />;
}

/** The answer failed: the app's one error state (states.tsx Failed), always with Try again. Never a zero. */
export function ListFailed({ what, retry, line }: { what: string; retry?: (() => void) | null; line?: string }) {
  return <Failed what={what} line={line} retry={retry ?? reloadPage} mark="failed" />;
}
