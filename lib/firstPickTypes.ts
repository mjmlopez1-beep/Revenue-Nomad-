/** What GET /api/table?firstPicks=1 answers (lib/firstPicks.ts), and the counts the page says. Pure: the page and the checks read it. */
import type { PickCan } from "./dayTypes";
import { creditsSay } from "./priceWords";

export interface FirstPick {
  id: string;
  /** Null: locked for this member. Described by `head` and `sub`, never named. */
  name: string | null;
  /** "Alderbrook Labs is hiring a Head of Sales." */
  head: string;
  sub: string;
  /** "unlock": on Free, the ordinary unlock opens it for FirstPicks.price credits. */
  can: PickCan | "unlock";
}
/** One person who can hire at a company the member just added. `open`: their email, once it is unlocked; `price` is then what it took. */
export interface FirstEmail {
  id: string;
  co: { id: string; name: string };
  name: string;
  title: string | null;
  price: number;
  left: number;
  open?: string;
}
/** On Free, the company "Unlock company" opened: what the member got, and what it took. Real numbers from their own credit history. */
export interface FirstOpened {
  id: string;
  name: string;
  head: string;
  sub: string;
  /** Who decides there, when Merlin has their name. */
  decides?: { name: string; title: string | null };
  /** Their way in there: "You know Priya, who works there." */
  way?: string;
  spent: number;
  left: number;
  /** It is in their pipeline. */
  added: boolean;
}
export interface FirstPicks {
  /** Best first: the three shown, then the ones behind them. */
  picks: FirstPick[];
  /** The trial's opens left today. */
  opens?: { left: number; of: number };
  /** On Free: "Unlock company" opens the first one. `day` goes with it (the unlock action's `setup`). */
  unlock?: { price: number; credits: number; day: string };
  opened?: FirstOpened;
  /** In the trial and on Pro, once their companies are in the pipeline. */
  email?: FirstEmail;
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
export function leftWords(rows: readonly FirstPick[], can: number, x: Pick<FirstPicks, "unlock" | "opens">): string | null {
  if (can >= rows.length) return null;
  if (x.unlock) return null;
  if (x.opens) return `Your trial opens ${x.opens.of} companies a day. More open tomorrow.`;
  return "The locked ones open on their own page.";
}
/** Free's button: the first company on screen, when it takes an unlock. Null: nothing to unlock there. `short`: too few credits. */
export function unlockAsk(rows: readonly FirstPick[], u: FirstPicks["unlock"]): { p: FirstPick; price: number; short: boolean } | null {
  const p = rows[0];
  if (!u || !p || (p.can !== "unlock" && p.can !== "open-free")) return null;
  const price = p.can === "unlock" ? u.price : 0;
  return { p, price, short: u.credits < price };
}
export const shortWords = (what: "company" | "email", price: number, have: number): string => `This ${what} costs ${creditsSay(price)}. You have ${have}.`;
