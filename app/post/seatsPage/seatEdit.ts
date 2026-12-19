import type { Cell } from "@/lib/tableTypes";
/**
 * The seat view: Your seats opened on one seat with its editor open (SeatEditor.tsx). Kept here, outside the page, like
 * Find's start (find/start.ts), so any place that shows a seat of the member's own opens it with one call, and the
 * existing openSeats(id) keeps its meaning elsewhere (the fill-in at that seat).
 */
let pending: string | null = null;

/** Ask Your seats to open this seat in its editor the next time it reads (YourSeats, Seats on a phone). */
export function setSeatEdit(id: string | null) {
  pending = id;
}
/** The seat to open in its editor, once. */
export function takeSeatEdit(id?: string | null): boolean {
  if (!pending || (id && pending !== id)) return false;
  pending = null;
  return true;
}
/** Is a seat waiting to open in its editor (without taking it)? */
export const seatEditWaiting = () => pending;

/** Open one of the member's own seats in its editor: the seat view. */
export function openSeatView(openSeats: (engagementId?: string) => void, id: string) {
  setSeatEdit(id);
  openSeats(id);
}

/** The facts of a seat the editor lists, in the order a fractional tells it, with the word its button uses. */
export const EDIT_FIELDS: { key: string; label: string; word: string }[] = [
  { key: "role", label: "Title", word: "title" },
  { key: "function", label: "Function", word: "function" },
  { key: "type", label: "Seat type", word: "seat type" },
  { key: "status", label: "Status", word: "status" },
  { key: "start", label: "Start month", word: "start" },
  { key: "end", label: "End month", word: "end" },
  { key: "hours", label: "Hours a week", word: "hours" },
  { key: "rate", label: "Rate", word: "rate" },
  { key: "reason", label: "Why they hired you", word: "reason" },
];

/**
 * What the member can do with one fact on their own seat: change it (their own answer, what Merlin's records or a posting
 * said, or the function, which is always the holder's), add it (nothing on file), or report it (another member added it).
 */
export function editKind(field: string, cell: Cell | undefined): "change" | "add" | "report" | null {
  if (!cell) return null;
  if (cell.s === "empty") return "add";
  if (cell.s !== "value") return null;
  if (cell.mine || field === "function" || cell.system || !!cell.from) return "change";
  return "report";
}
