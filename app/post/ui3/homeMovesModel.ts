/**
 * Home's first move, the rules (HomeMoves.tsx draws it): which of today's moves Home leads with, and the one
 * action it offers when no company fits yet. Pure, so the checks run it (scripts/test-phase3a.mts).
 */
import type { Me } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { noteFacts } from "@/lib/moveNote";
import { TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { planKind, proOpensUsed } from "../display";

/**
 * The trial at its daily cap, in the one sentence every page says it in (team a100gate's shared cap words; kept local
 * here, word for word, so Home's first move never waits on it).
 */
export const trialCapLine = (of: number = TRIAL_OPENS_DAILY) => `Today's ${of} free opens are used. More open tomorrow.`;
/** The trial's opens for today are all used: a locked company does not open until tomorrow. */
export const trialCapped = (me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">>) => planKind(me) === "trial" && proOpensUsed(me);

/** A move's company as Home holds it, when it does: a seat of the member's own there makes it their client. */
type WithRec = { i?: { c: { engagements?: readonly { yours?: boolean }[] } } };

/**
 * The move Home leads with: the best one Merlin can draft a note for, else the best one (today's moves are best first).
 * Never the member's own client, a company where they hold or held a seat (features audit F14). At the trial's daily
 * cap, a move that needs no open leads; with none, the first move still shows and says the cap (trialCapLine).
 */
export function leadMove<T extends { m: Move; w: { row: RadarRow } } & WithRec>(list: readonly T[], me: Me): T | null {
  const theirs = list.filter((x) => !(x.i?.c.engagements ?? []).some((e) => e.yours));
  const best = (xs: readonly T[]) => xs.find((x) => !!noteFacts(x.m, x.w.row, me)) ?? xs[0] ?? null;
  if (trialCapped(me)) return best(theirs.filter((x) => !x.m.hidden)) ?? best(theirs);
  return best(theirs);
}

/** The one action that creates value when no company fits yet: the first Getting started step not done of these three. */
export function emptyAction(steps: readonly { key: string; done: boolean }[]): { key: "seat" | "icp" | "alert"; label: string; line: string } {
  const done = (k: string) => !!steps.find((x) => x.key === k)?.done;
  if (!done("seat")) return { key: "seat", label: "Add a seat you held", line: "Each seat you add is a way in, and earns credits." };
  if (!done("icp")) return { key: "icp", label: "Set your ideal client", line: "Say who you sell to and Merlin looks again with it." };
  return { key: "alert", label: "Save a list with an alert", line: "Merlin tells you the day a company on it starts hiring." };
}

