/**
 * One answer to "is this seat going now", for every surface (the company page, the routes, Home, the notes and the
 * connector): the page said "there now" while the connector said "held" for the same seat.
 *
 * A seat is past only where the record says it ended: its status, or an end month (shown, or behind a lock). A seat with
 * no end and nothing saying it ended is going (owner, Dec 4, 2026). `stated` is the narrower question, whether the record
 * says so outright: only that may stand as proof that two people were there at the same time.
 */
export function goingNow(status: string | null | undefined, end: string | null | undefined, endLocked = false): boolean {
  if (status === "Ended" || status === "Closed") return false;
  if (status === "Active" || statedOngoing(end)) return true;
  return !end && !endLocked;
}
const statedOngoing = (end: string | null | undefined) => (end ?? "").trim().toLowerCase() === "ongoing";
export const statedNow = (status: string | null | undefined, end: string | null | undefined): boolean => status !== "Ended" && status !== "Closed" && (status === "Active" || statedOngoing(end));

type CellLike = { s: string; v?: string } | null | undefined;
const val = (c: CellLike) => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
/** The same, from a seat's cells as a member sees them. */
export const seatGoing = (e: { cells: Record<string, unknown> }): boolean =>
  goingNow(val(e.cells.status as CellLike), val(e.cells.end as CellLike), (e.cells.end as CellLike)?.s === "locked");

/**
 * A note may tell someone "you hold the seat": going, and the record gives a reason to say so (its status, "Ongoing", or a
 * start month with no end). A seat with no dates and no status says nothing either way, so a note never claims it is theirs now.
 */
export const saidNow = (status: string | null | undefined, start: string | null | undefined, end: string | null | undefined, endLocked = false): boolean =>
  goingNow(status, end, endLocked) && (statedNow(status, end) || !!start);
export const seatSaidNow = (e: { cells: Record<string, unknown> }): boolean =>
  saidNow(val(e.cells.status as CellLike), val(e.cells.start as CellLike), val(e.cells.end as CellLike), (e.cells.end as CellLike)?.s === "locked");
