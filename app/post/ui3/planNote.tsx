"use client";

/**
 * What Your first reply adds to a note it opens (FirstReply.tsx): "Note 1 of 3", why now, and "Not this one". The note itself is
 * Merlin's one drafted note, in whichever sheet draws it (MoveNote.tsx NoteSheet, Warm.tsx AskSheet). Opened from anywhere else
 * there is no plan around it, and both sheets are as they were.
 */
import { createContext, useContext } from "react";

export interface PlanNote {
  /** "Note 1 of 3" */
  tab: string;
  /** "Head of Sales posted 4 days ago" */
  why: string;
  /** Not this company: it leaves the plan, and the next one takes its place. */
  skip: () => void;
}
export const PlanNoteCtx = createContext<PlanNote | null>(null);

export function PlanNoteTop() {
  const p = useContext(PlanNoteCtx);
  return p ? (
    <div className="rp-note" data-plan-note>
      <span className="rp-tab gold">{p.tab}</span>
      <p className="rp-why">
        <b>Why now</b> {p.why}
      </p>
    </div>
  ) : null;
}
export function PlanNoteSkip() {
  const p = useContext(PlanNoteCtx);
  return p ? (
    <button type="button" className="rp-link" data-plan-skip onClick={p.skip}>
      Not this one
    </button>
  ) : null;
}
