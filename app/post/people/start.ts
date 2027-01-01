/**
 * What the People page opens on when another place sends the member there (Getting started's step
 * 3, "Map your warm paths"): a view and the step beside the table. Set just before opening it.
 *
 * Reading it changes nothing: React may start drawing the page, throw that away and start again (its code or data still on
 * the way, a message shown meanwhile), and the second drawing must find it too. The page says when it is on screen
 * (peopleStarted), and an unused one is forgotten after a while, so a later visit from the menu opens as usual.
 */
import type { PeopleView } from "./peopleModel";

export type PeopleStart = { view?: PeopleView; step?: boolean };
let next: (PeopleStart & { at: number }) | null = null;
export const setPeopleStart = (x: PeopleStart | null) => {
  next = x && { ...x, at: Date.now() };
};
export const peopleStart = (): PeopleStart | null => (next && Date.now() - next.at < 20_000 ? next : null);
/** The page is on screen. Drawn again within a second (its data came), it still opens on the same view. */
export const peopleStarted = (): (() => void) => {
  const was = next;
  const t = setTimeout(() => next === was && (next = null), 1000);
  return () => clearTimeout(t);
};
