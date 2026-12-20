import type { CompanyRec, EngagementRec } from "./tableTypes";

export const isOpenSeat = (e: EngagementRec) =>
  !e.closed && (e.source === "Demand scan" || (e.cells.status?.s === "value" && e.cells.status.v === "Open role"));

// Include closed tracked postings for the history and change counts.
export const hasHiringData = (c: CompanyRec) => c.engagements.some(e => e.opened || isOpenSeat(e));

export function openingTitleKey(company:string,t:string) {
  const k = t
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\b(fractional|part[- ]time|interim|contract|remote|hybrid)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return k ? `${company}\u0000${k}` : null;
}
