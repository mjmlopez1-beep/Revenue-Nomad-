import type { CompanyRec, EngagementRec } from "./tableTypes";

export const isOpenSeat = (e: EngagementRec) =>
  !e.closed && (e.source === "Demand scan" || (e.cells.status?.s === "value" && e.cells.status.v === "Open role"));

// Include closed tracked postings for the history and change counts.
export const hasHiringData = (c: CompanyRec) => c.engagements.some(e => e.opened || isOpenSeat(e));
