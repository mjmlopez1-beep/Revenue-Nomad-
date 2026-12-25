"use client";

/**
 * Said above a note that starts from Who's looking (Looking.tsx sets it around the sheet): Merlin knows the company, never who it was,
 * so a note that mentions the visit would be about someone who may never have looked. Every sheet that draws a note reads it.
 */
import { createContext, useContext } from "react";

export const FromVisit = createContext(false);
export function DontMention() {
  return useContext(FromVisit) ? (
    <p className="lk-dont" data-dont-mention>
      Don&apos;t mention the visit, because Merlin can&apos;t tell who it was.
    </p>
  ) : null;
}
