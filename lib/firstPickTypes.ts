/** What GET /api/table?firstPicks=1 answers (lib/firstPicks.ts), and the counts the page says. Pure: the page and the checks read it. */
import type { PickCan } from "./dayTypes";

export interface FirstPick {
  id: string;
  /** Null: locked for this member. Described by `head` and `sub`, never named. */
  name: string | null;
  /** "Alderbrook Labs is hiring a Head of Sales." */
  head: string;
  sub: string;
  can: PickCan;
}
export interface FirstPicks {
  /** Best first: the three shown, then the ones behind them. */
  picks: FirstPick[];
  /** The trial's opens left today. */
  opens?: { left: number; of: number };
  /** On Free: one company opens free a day. */
  free?: true;
}

/** The rows on screen that "Add" takes, for no credit: never more locked ones than the trial's opens left today. */
export function addable(rows: readonly FirstPick[], opens?: { left: number }): FirstPick[] {
  let left = opens ? opens.left : Infinity;
  return rows.filter((r) => r.can === "add" || r.can === "open-free" || (r.can === "open-add" && left-- > 0));
}
/** The button's true number: "Add all 3", "Add both", "Add this one", and where some rows stay locked, "Add the first 2". */
export function addWords(n: number, rows: number): string {
  if (n < rows) return n === 1 ? "Add the first one" : `Add the first ${n}`;
  return n === 1 ? "Add this one" : n === 2 ? "Add both" : `Add all ${n}`;
}
export const firstHead = (n: number): string => (n === 0 ? "No company is hiring for you yet." : n === 1 ? "Your first company." : `Your first ${n} companies.`);
/** Under the rows, when "Add" leaves some: why, in one line. */
export function leftWords(rows: readonly FirstPick[], can: number, x: Pick<FirstPicks, "free" | "opens">): string | null {
  if (can >= rows.length) return null;
  if (x.free) return can ? "Free opens 1 company a day. Pro opens every company." : "Pro opens every company.";
  if (x.opens) return `Your trial opens ${x.opens.of} companies a day. More open tomorrow.`;
  return "The locked ones open on their own page.";
}
