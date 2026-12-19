/**
 * What a company page should do the moment it opens, when the journey on Home sent the member there
 * (app/post/journey.ts, TradingPost runJourney): "draft" opens the drafted note at once (the step is "Draft a
 * note", so the note is what shows, never a page to hunt through), "email" scrolls to who decides there, where
 * each person's email and the way to find it are, "evidence" scrolls to the opportunity evidence (a card's See the
 * evidence), "day1" scrolls to Day 1's step card (lib/day1.ts) and opens the note when drafting is the step. Taken once by the company it names. No dependencies: the main
 * bundle imports it without pulling in the new design's pages.
 */
export type CompanyIntent = "draft" | "email" | "evidence" | "day1";
let intent: { id: string; k: CompanyIntent } | null = null;
export const setCompanyIntent = (id: string, k: CompanyIntent) => void (intent = { id, k });
/** The intent for this company, once: a second visit opens the page as usual. */
export function takeCompanyIntent(id: string): CompanyIntent | null {
  if (!intent || intent.id !== id) return null;
  const k = intent.k;
  intent = null;
  return k;
}
