"use client";

/**
 * What Your first reply adds to a note it opens (FirstReply.tsx). The note itself is Merlin's one drafted note, in whichever sheet
 * draws it (MoveNote.tsx NoteSheet, Warm.tsx AskSheet, FollowUpSheet.tsx). Opened from the plan, the sheet has "Note 1 of 3" and
 * why now on one line, then the note, then its one way to send it; every other way waits behind "Other ways". Opened from anywhere
 * else there is no plan around it, and all three sheets are as they were.
 */
import { createContext, useContext, useEffect } from "react";
import type { OpenedNote } from "@/lib/pipeline";

/** Who the note went to, as Mark as sent would record it: kept until the member says whether they sent it. */
export type UsedNote = Pick<OpenedNote, "to" | "channel" | "intro" | "route" | "follow">;
export interface PlanNote {
  /** A follow-up's title, in the words of the button that opened it: "Reply to Omar". */
  title?: string;
  /** "Note 1 of 3". Empty on a follow-up. */
  tab: string;
  /** Which company, and why now: "Northwind Labs · posted 4 days ago", "Halcyon Freight · Dana introduced you"; on a follow-up "Quarry Analytics · sent 5 days ago". */
  why: string;
  /** A follow-up to someone Merlin has no email for: "Paste the note where you wrote to Marisol." */
  paste?: string;
  /** Not this company: it leaves the plan, and the next one takes its place. Null where there is nothing to swap. */
  skip: (() => void) | null;
  /** Copied, or opened in their mail: Home asks "Did you send the note to Priya?" until it is answered. */
  used: (n: UsedNote) => void;
  /** "Not yet": asked again another day. */
  notYet: () => void;
  /** The note is on the screen. */
  drawn?: () => void;
}
export const PlanNoteCtx = createContext<PlanNote | null>(null);
export const usePlanNote = (): PlanNote | null => useContext(PlanNoteCtx);
export const PLAN_WAYS = "Other ways";

export function PlanNoteTop() {
  const p = usePlanNote();
  const drawn = p?.drawn;
  useEffect(() => {
    drawn?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return p?.tab || p?.why ? (
    <p className="rp-note" data-plan-note>
      {p.tab ? <span className="rp-tab gold">{p.tab}</span> : null}
      <span className="rp-why" title={p.why}>
        {p.why}
      </span>
    </p>
  ) : null;
}
export function PlanNoteSkip() {
  const p = usePlanNote();
  return p?.skip ? (
    <button type="button" className="rp-link" data-plan-skip onClick={p.skip}>
      Not this one
    </button>
  ) : null;
}
