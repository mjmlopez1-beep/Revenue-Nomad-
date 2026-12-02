/**
 * Home's first move, the rules (HomeMoves.tsx draws it): which of today's moves Home leads with, and the one
 * action it offers when no company fits yet. Pure, so the checks run it (scripts/test-phase3a.mts).
 */
import type { Me } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { noteFacts } from "@/lib/moveNote";

/** The move Home leads with: the best one Merlin can draft a note for, else the best one (today's moves are best first). */
export function leadMove<T extends { m: Move; w: { row: RadarRow } }>(list: readonly T[], me: Me): T | null {
  return list.find((x) => !!noteFacts(x.m, x.w.row, me)) ?? list[0] ?? null;
}

/** The one action that creates value when no company fits yet: the first Getting started step not done of these three. */
export function emptyAction(steps: readonly { key: string; done: boolean }[]): { key: "seat" | "icp" | "alert"; label: string; line: string } {
  const done = (k: string) => !!steps.find((x) => x.key === k)?.done;
  if (!done("seat")) return { key: "seat", label: "Add a seat you held", line: "Each seat you add becomes a way in, and what Merlin doesn't have yet earns you credits." };
  if (!done("icp")) return { key: "icp", label: "Set your ideal client", line: "Say who you sell to and Merlin looks again with it." };
  return { key: "alert", label: "Save a list with an alert", line: "Merlin watches the list and tells you the day a company on it starts hiring." };
}

