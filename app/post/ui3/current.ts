/** The key on screen, as the new design's nav marks it (no styles here: TradingPost imports it directly). */
export function ui3Current(page: string, recordType: string, tab: string, recordOpen: boolean, nav2Current: string | null, recordFrom: string | null = null): string | null {
  // A record opened from a page (Crystal Ball, Home, Warm Paths, Pipeline...) sits under that page, as its breadcrumb says; from a list, under Companies.
  // One opened from the top bar's search is from no page (the search is on all of them): the caller passes no recordFrom,
  // and it sits under Companies. Home stayed marked with a company open before (audit 2026-12-09).
  if (recordOpen) return recordFrom && recordFrom !== "table" ? (recordFrom === "getin" || recordFrom === "network" ? "warm" : recordFrom) : "companies";
  if (page === "today") return "today";
  if (page === "radar") return "radar";
  // My Network is part of Warm Paths (owner, 2026-12-11).
  if (page === "warm" || page === "getin" || page === "network") return "warm";
  if (page === "table" && recordType === "companies" && tab !== "hiring") return "companies";
  // Your seats is its own item under Work (the new look's rail marks Seats for it); Plan and billing its own in the gear.
  if (page === "seats") return "yourseats";
  if (page === "billing") return "billing";
  // Referrals is a tab of its own in Community (the look before keeps it on Fractionals).
  if (page === "referrals") return "referrals";
  return nav2Current;
}

/**
 * The browser tab's words for an open company: the name its page shows (ui3/model.ts coName). The trial names a
 * company that is still locked (CompanyRec.shownName); the tab said "Locked company" over a named page before, and
 * went on saying it (audit 2026-12-09).
 */
export const recordTitle = (c: { hidden?: boolean; shownName?: string | null; name: string }) => (c.hidden ? c.shownName || "Locked company" : c.name);
