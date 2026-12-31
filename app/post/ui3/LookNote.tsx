"use client";

/**
 * Said above a note that starts from Who's looking (Looking.tsx sets it around the sheet): Merlin knows the company, never who it was,
 * so a note that mentions the visit would be about someone who may never have looked. Every sheet that draws a note reads it.
 */
import { createContext, useContext } from "react";

export const FromVisit = createContext(false);
/** The member's own website, for a note that sends it (look2/site/SendTo.tsx): every sheet that draws a note puts it under their name. */
export const NoteSite = createContext<string | null>(null);
export function DontMention() {
  return useContext(FromVisit) ? (
    <p className="lk-dont" data-dont-mention>
      Merlin can&apos;t tell who visited, so don&apos;t mention the visit.
    </p>
  ) : null;
}
