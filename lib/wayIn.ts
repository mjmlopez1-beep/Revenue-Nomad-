/**
 * A company's way in, decided once (QA audit FUNC-1: Crystal Ball said "ask the fractional who held a seat" where the
 * company's own page said "Write to them yourself" and Home drafted a note to who decides).
 *
 * Every page reads different things about a company (Home the member's record of it, Crystal Ball its row and their
 * files, the company page the routes found for it). Each turns what it has into the same five facts, and this one
 * function picks the way in from them, strongest first:
 *
 *   know     someone the member knows there (met, messaged, or in their own files)
 *   intro    someone the member knows can introduce them
 *   holder   a fractional who holds or held a seat there, by name (warmHolder): someone the member can write to
 *            who knows who decides. A warm way in leads a cold note (owner, Dec 16, 2026: "a cold contact is not a
 *            warm way in")
 *   buyer    a person who decides is on file: a note to them directly ("Write to them directly"), never met
 *   holder   a fractional who holds or held a seat there, not named yet (a lock): after the note to who decides
 *   role     an open role in their function to reply to
 *   none     nothing on file yet
 *
 * Pure, with no imports: lib/moves.ts (Home, Today, the connector), app/post/crystal/crystalModel.ts (Crystal Ball),
 * app/post/ui3/coIntel.ts (the company page) and app/post/ui3/Crystal.tsx (Crystal Ball's cards) call it.
 */
export type WayInKind = "know" | "intro" | "buyer" | "holder" | "role" | "none";

export interface WayInFacts {
  know?: boolean;
  intro?: boolean;
  buyer?: boolean;
  holder?: boolean;
  /** The fractional who held a seat there is named to the member (they can write to them): a warm way in, ahead of a cold note. */
  warmHolder?: boolean;
  role?: boolean;
}

/** Strongest first. */
export const WAY_IN_ORDER: readonly Exclude<WayInKind, "none">[] = ["know", "intro", "buyer", "holder", "role"];

/** The one decision: the strongest way in these facts hold. */
export function wayInKind(f: WayInFacts): WayInKind {
  if (f.know) return "know";
  if (f.intro) return "intro";
  if (f.warmHolder) return "holder";
  for (const k of WAY_IN_ORDER) if (f[k]) return k;
  return "none";
}

/** A way in through a person the member already has a tie to. A note to who decides and a reply to a posting are not warm. */
export const isWarmWayIn = (k: WayInKind): boolean => k === "know" || k === "intro" || k === "holder";

/** Each kind in a few words, for a small label. */
export const WAY_IN_WORDS: Record<WayInKind, string> = {
  know: "You know someone there",
  intro: "An introduction",
  buyer: "Write to who decides",
  holder: "Through a fractional",
  role: "Reply to the open role",
  none: "No path yet",
};
