/**
 * Crystal Ball's signal chips in words (owner beta 2026-12-03: "Building, what does that mean? I hover over it, doesn't
 * explain anything", "very monotone"): each kind of signal and each strength has its own color (crystal.css, by the
 * `tone` here) and one plain sentence that says what it means and why it matters. The chip's tooltip and the legend
 * both read these, so they never disagree. Pure, so the checks read it.
 */
import type { TuneGroup } from "@/lib/radar/tune";

/** The short words on a chip for each kind of signal (the tabs say the same). */
export const GROUP_WORD: Record<TuneGroup, string> = { role: "Role posted", seat: "Seat ending", lead: "Leadership change", adj: "Hired a fractional recently", rep: "Hired fractionals before", grow: "Growth", gap: "Leadership gap" };

/** Each kind of signal in one plain sentence: what happened, and why it matters to a fractional. */
export const GROUP_HELP: Record<TuneGroup, string> = {
  role: "A fractional role like yours is posted, so they are hiring for it right now.",
  seat: "A fractional seat like yours ended or is a year in, so the work may need someone new.",
  lead: "A leader left or a new one arrived, and new leaders often bring in help fast.",
  adj: "They just hired a fractional in another function, and companies that bring in one often add the next.",
  rep: "They have hired fractionals before, so they already know how to work with one.",
  grow: "They are growing (new money, sales hires or more people), which creates work before there is budget for a full-time hire.",
  gap: "Their team page shows no leader in your function, so someone still has to own that work.",
};

/** Each kind's color in the chips and the legend (crystal.css .sg-<tone>): brand evergreen, lime, gold and moss, plus plum, sky and coral. */
export const GROUP_TONE: Record<TuneGroup, "gold" | "moss" | "plum" | "sky" | "ever" | "lime" | "coral"> = { role: "gold", seat: "moss", lead: "plum", adj: "sky", rep: "ever", grow: "lime", gap: "coral" };

export type Strength = "High" | "Medium" | "Low";
/** Each band in one plain sentence (STRENGTH_LEGEND in short): the one scale, Likely: High, Medium or Low. */
export const STRENGTH_HELP: Record<Strength, string> = {
  High: "Likely: High. Recent signs that add up. The likeliest to bring in a fractional soon, so reach out now.",
  Medium: "Likely: Medium. The signs are adding up. Not urgent yet, and a good time to get known there.",
  Low: "Likely: Low. One sign so far. Worth watching, and worth acting on if another appears.",
};
export const STRENGTHS: Strength[] = ["High", "Medium", "Low"];
/**
 * High with nothing dated (release review 2026-12-11): the signs are strong, but Merlin can't say they are recent, so it
 * never says "reach out now". It says when Merlin first saw them instead (crystalModel.ts strengthOf).
 */
export const HIGH_UNDATED_HELP = "Likely: High. Strong signs, with no date on them yet. Check they still hold before you reach out.";
/** The strength's sentence, softened for High when nothing is dated. */
export const strengthHelp = (st: { word: Strength; dated: boolean }) => (st.word === "High" && !st.dated ? HIGH_UNDATED_HELP : STRENGTH_HELP[st.word]);
