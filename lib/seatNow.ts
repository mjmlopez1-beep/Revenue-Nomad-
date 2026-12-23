/**
 * One answer to "is this seat going now", for every surface (the company page, the routes, Home, the notes, the scores, the
 * connector and the public pages). The page once said "there now" while the connector said "held" for the same seat.
 *
 * The owner's rule (Dec 23, 2026, in place of the Dec 4 rule for a seat with no dates at all):
 *   Its status says Ended, or it has an end month (shown, or behind a lock): past.
 *   Its status says Active, its end says Ongoing, or it has a start and no end: now.
 *   No start, no end and no status: past everywhere, because people often won't know old dates. Never "now" or "current".
 *
 * A seat with no dates at all is also `undated`: it is said as past, but its holder may still be there. So they are a fellow
 * fractional to say hello to, and never someone to ask for an introduction to that company (seatPeer). It says nothing about
 * the company either: not that it has a leader now, nor that a seat ended or is open again.
 *
 * `stated` is the narrower question, whether the record says "going" outright: only that proves two people were there at once.
 */
type Fact = string | null | undefined;
const statedOngoing = (end: Fact) => (end ?? "").trim().toLowerCase() === "ongoing";
const overBy = (status: Fact) => status === "Ended" || status === "Closed";
export const statedNow = (status: Fact, end: Fact): boolean => !overBy(status) && (status === "Active" || statedOngoing(end));

export function goingNow(status: Fact, start: Fact, end: Fact, endLocked = false): boolean {
  if (overBy(status)) return false;
  return statedNow(status, end) || (!!start && !end && !endLocked);
}
/** No start, no end and nothing that says whether it is going: past in every word, and its holder may still be there. */
export const undatedSeat = (status: Fact, start: Fact, end: Fact, endLocked = false): boolean => !overBy(status) && status !== "Active" && !start && !end && !endLocked;

type CellLike = { s: string; v?: string } | null | undefined;
type SeatCells = { cells: Record<string, unknown> };
const val = (c: CellLike) => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
const facts = (e: SeatCells): [Fact, Fact, Fact, boolean] => {
  const [status, start, end] = [e.cells.status, e.cells.start, e.cells.end] as CellLike[];
  // A start behind a lock is still a start.
  return [val(status), val(start) ?? (start?.s === "locked" ? "locked" : null), val(end), end?.s === "locked"];
};
/** The same, from a seat's cells as a member sees them. */
export const seatGoing = (e: SeatCells): boolean => goingNow(...facts(e));
export const seatUndated = (e: SeatCells): boolean => undatedSeat(...facts(e));
/** Its holder is a peer: caught up with, never asked for an introduction there. In the seat now, or no dates say they left. */
export const seatPeer = (e: SeatCells): boolean => seatGoing(e) || seatUndated(e);
